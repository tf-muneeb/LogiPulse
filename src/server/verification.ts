import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { riderDocuments, riders, users, type DocumentKind, type VerificationStatus } from "@/db/schema";
import {
  ALL_DOCS,
  OPTIONAL_DOCS,
  PROFILE_FIELD_LABEL,
  REQUIRED_DOCS,
  docLabel,
  licenseExpired,
  licenseExpiringSoon,
  missingProfileFields,
  type DriverProfile,
} from "@/lib/domain";
import { deleteDocument, uploadDocument } from "./cloudinary";
import { emit } from "./events";
import { errors } from "./http";
import { notify } from "./notifications";

/** A data URL the browser produced from a downscaled image. */
export function parseImageDataUrl(dataUrl: string) {
  const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
  if (!m) throw errors.badRequest("Upload a PNG, JPEG or WebP image.");
  const data = Buffer.from(m[2], "base64");
  if (data.byteLength < 1024) throw errors.badRequest("That image looks empty. Take a clearer photo.");
  if (data.byteLength > 3_000_000) throw errors.badRequest("That image is over 3 MB. Take the photo again at a lower resolution.");
  return { mime: m[1], data };
}

/** Every document kind is collected from every driver; only some of them block submission. */
export const requiredDocsFor = (): DocumentKind[] => REQUIRED_DOCS;

type RiderRow = {
  vehicle: string;
  plate: string | null;
  status: VerificationStatus;
  note: string | null;
  submittedAt: Date | null;
  reviewedAt: Date | null;
  accountStatus: string;
  name: string;
  email: string;
  phone: string | null;
  legalName: string | null;
  cnicNumber: string | null;
  licenseNumber: string | null;
  licenseExpiry: string | null;
  vehicleMake: string | null;
  vehicleModel: string | null;
  vehicleColor: string | null;
  vehicleYear: number | null;
  profileUpdatedAt: Date | null;
};

async function loadRider(riderId: string): Promise<RiderRow> {
  const [r] = await db
    .select({
      vehicle: riders.vehicle,
      plate: riders.plate,
      status: riders.verificationStatus,
      note: riders.verificationNote,
      submittedAt: riders.verificationSubmittedAt,
      reviewedAt: riders.verificationReviewedAt,
      accountStatus: users.status,
      name: users.name,
      email: users.email,
      phone: users.phone,
      legalName: riders.legalName,
      cnicNumber: riders.cnicNumber,
      licenseNumber: riders.licenseNumber,
      licenseExpiry: riders.licenseExpiry,
      vehicleMake: riders.vehicleMake,
      vehicleModel: riders.vehicleModel,
      vehicleColor: riders.vehicleColor,
      vehicleYear: riders.vehicleYear,
      profileUpdatedAt: riders.profileUpdatedAt,
    })
    .from(riders)
    .innerJoin(users, eq(users.id, riders.userId))
    .where(eq(riders.userId, riderId));
  if (!r) throw errors.notFound("Rider");
  return r;
}

const toProfile = (r: RiderRow): DriverProfile => ({
  legalName: r.legalName,
  phone: r.phone,
  cnicNumber: r.cnicNumber,
  licenseNumber: r.licenseNumber,
  licenseExpiry: r.licenseExpiry,
  vehicle: r.vehicle,
  vehicleMake: r.vehicleMake,
  vehicleModel: r.vehicleModel,
  vehicleColor: r.vehicleColor,
  vehicleYear: r.vehicleYear,
  plate: r.plate,
});

/**
 * The driver's own onboarding state: profile, documents, what's still missing, and where the
 * review stands. Document images are referenced by an authorized route on this app, never by
 * a Cloudinary URL, so a copied link is useless without the session.
 */
export async function getVerification(riderId: string) {
  const r = await loadRider(riderId);
  const docs = await db
    .select({ kind: riderDocuments.kind, bytes: riderDocuments.bytes, uploadedAt: riderDocuments.uploadedAt })
    .from(riderDocuments)
    .where(eq(riderDocuments.riderId, riderId));
  const uploaded = new Set(docs.map((d) => d.kind));
  const profile = toProfile(r);
  const missingFields = missingProfileFields(profile);
  const missingDocs = REQUIRED_DOCS.filter((k) => !uploaded.has(k));

  return {
    status: r.status,
    note: r.note,
    accountStatus: r.accountStatus,
    submittedAt: r.submittedAt?.toISOString() ?? null,
    reviewedAt: r.reviewedAt?.toISOString() ?? null,
    profileUpdatedAt: r.profileUpdatedAt?.toISOString() ?? null,
    profile,
    required: REQUIRED_DOCS,
    optional: OPTIONAL_DOCS,
    missingDocs,
    missingFields,
    missingFieldLabels: missingFields.map((f) => PROFILE_FIELD_LABEL[f]),
    licenseExpired: licenseExpired(r.licenseExpiry),
    licenseExpiringSoon: licenseExpiringSoon(r.licenseExpiry),
    complete: missingFields.length === 0 && missingDocs.length === 0 && !licenseExpired(r.licenseExpiry),
    documents: ALL_DOCS.filter((k) => uploaded.has(k)).map((k) => {
      const d = docs.find((x) => x.kind === k)!;
      return {
        kind: k,
        label: docLabel(k),
        bytes: d.bytes,
        // Streamed by /api/rider/verification/documents/<kind>, which checks the session first.
        url: `/api/rider/verification/documents/${k}`,
        uploadedAt: d.uploadedAt.toISOString(),
      };
    }),
  };
}

export type VerificationState = Awaited<ReturnType<typeof getVerification>>;

const EDITABLE = new Set<VerificationStatus>(["unverified", "pending", "rejected"]);

function assertEditable(r: RiderRow) {
  if (r.accountStatus !== "active") throw errors.forbidden("This account is suspended. Contact LogiPulse operations.");
  if (!EDITABLE.has(r.status)) throw errors.conflict("Your profile is already approved. Contact operations to change it.");
}

/**
 * Saves whatever the driver has filled in so far. Partial by design: the form is long, and
 * losing half of it to a dropped connection is how people abandon onboarding.
 */
export async function saveProfileDraft(riderId: string, input: Record<string, unknown>) {
  const r = await loadRider(riderId);
  assertEditable(r);

  const str = (k: string) => {
    const v = input[k];
    if (v === undefined) return undefined;
    const s = String(v).trim();
    return s === "" ? null : s;
  };
  const riderPatch: Record<string, unknown> = {};
  for (const [field, column] of [
    ["legalName", "legalName"],
    ["cnicNumber", "cnicNumber"],
    ["licenseNumber", "licenseNumber"],
    ["licenseExpiry", "licenseExpiry"],
    ["vehicleMake", "vehicleMake"],
    ["vehicleModel", "vehicleModel"],
    ["vehicleColor", "vehicleColor"],
    ["plate", "plate"],
  ] as const) {
    const v = str(field);
    if (v !== undefined) riderPatch[column] = v;
  }
  if (input.vehicle !== undefined) riderPatch.vehicle = input.vehicle;
  if (input.vehicleYear !== undefined) {
    const n = Number(input.vehicleYear);
    riderPatch.vehicleYear = Number.isFinite(n) && n > 0 ? Math.trunc(n) : null;
  }

  await db.transaction(async (tx) => {
    if (Object.keys(riderPatch).length) {
      await tx
        .update(riders)
        .set({ ...riderPatch, profileUpdatedAt: new Date() })
        .where(eq(riders.userId, riderId));
    }
    const phone = str("phone");
    if (phone !== undefined) await tx.update(users).set({ phone, updatedAt: new Date() }).where(eq(users.id, riderId));
  });
  return getVerification(riderId);
}

/** Upload or replace one document. The old Cloudinary asset is overwritten in place. */
export async function putDocument(riderId: string, kind: DocumentKind, dataUrl: string) {
  const r = await loadRider(riderId);
  assertEditable(r);
  const { mime, data } = parseImageDataUrl(dataUrl);
  const asset = await uploadDocument({ data, mime, publicId: `${riderId}/${kind}` });
  await db
    .insert(riderDocuments)
    .values({ riderId, kind, publicId: asset.publicId, format: asset.format, bytes: asset.bytes, width: asset.width, height: asset.height })
    .onConflictDoUpdate({
      target: [riderDocuments.riderId, riderDocuments.kind],
      set: { publicId: asset.publicId, format: asset.format, bytes: asset.bytes, width: asset.width, height: asset.height, uploadedAt: new Date() },
    });
  return getVerification(riderId);
}

export async function removeDocument(riderId: string, kind: DocumentKind) {
  const r = await loadRider(riderId);
  assertEditable(r);
  const [row] = await db
    .delete(riderDocuments)
    .where(and(eq(riderDocuments.riderId, riderId), eq(riderDocuments.kind, kind)))
    .returning({ publicId: riderDocuments.publicId });
  if (row) await deleteDocument(row.publicId);
  return getVerification(riderId);
}

/** Locates one document for streaming. Callers do their own authorization first. */
export async function findDocument(riderId: string, kind: DocumentKind) {
  const [d] = await db
    .select({ publicId: riderDocuments.publicId, format: riderDocuments.format })
    .from(riderDocuments)
    .where(and(eq(riderDocuments.riderId, riderId), eq(riderDocuments.kind, kind)));
  if (!d) throw errors.notFound("Document");
  return d;
}

/** Driver submits the complete profile for review. */
export async function submitForReview(riderId: string) {
  const r = await loadRider(riderId);
  assertEditable(r);
  if (r.status === "pending") throw errors.conflict("Your application is already with operations.");
  const state = await getVerification(riderId);
  if (state.missingFields.length) {
    throw errors.badRequest(`Still to fill in: ${state.missingFieldLabels.join(", ")}.`);
  }
  if (state.missingDocs.length) {
    throw errors.badRequest(`Still to upload: ${state.missingDocs.map((k) => docLabel(k).toLowerCase()).join(", ")}.`);
  }
  if (state.licenseExpired) throw errors.badRequest("Your driving licence has expired. Renew it and upload the new one.");

  await db
    .update(riders)
    .set({
      verificationStatus: "pending",
      verificationSubmittedAt: new Date(),
      verificationNote: null,
      verificationReviewedAt: null,
      verificationReviewedBy: null,
    })
    .where(eq(riders.userId, riderId));
  await emit(db, { type: "rider.verification", riderId, actorId: riderId, data: { status: "pending" } });

  // Operations are told there is something to review; the driver gets their own confirmation.
  const admins = await db.select({ id: users.id }).from(users).where(eq(users.role, "admin"));
  await Promise.all([
    notify({
      userId: riderId,
      type: "verification.submitted",
      title: "Application submitted",
      body: "Your documents are with LogiPulse operations. We'll tell you as soon as they're checked.",
      link: "/rider/verification",
    }),
    ...admins.map((a) =>
      notify({
        userId: a.id,
        type: "verification.submitted",
        title: "Driver application to review",
        body: `${r.name} submitted their documents for verification.`,
        link: "/admin/riders",
        data: { riderId },
      }),
    ),
  ]);
  return getVerification(riderId);
}

/** Operations approves or rejects. A rejection must carry a reason the driver can act on. */
export async function reviewVerification(
  riderId: string,
  decision: Extract<VerificationStatus, "verified" | "rejected">,
  note: string | undefined,
  adminId: string,
) {
  const r = await loadRider(riderId);
  if (decision === "verified") {
    const state = await getVerification(riderId);
    if (state.missingFields.length || state.missingDocs.length) {
      throw errors.conflict(`${r.name}'s application is incomplete: ${[...state.missingFieldLabels, ...state.missingDocs.map(docLabel)].join(", ")}.`);
    }
    if (state.licenseExpired) throw errors.conflict(`${r.name}'s driving licence has expired. Reject and ask for a renewed one.`);
  } else if (!note?.trim()) {
    throw errors.badRequest("Tell the driver why, so they know what to correct.");
  }
  if (r.status === decision) throw errors.conflict(`${r.name} is already ${decision === "verified" ? "approved" : "rejected"}.`);

  await db
    .update(riders)
    .set({
      verificationStatus: decision,
      verificationNote: note?.trim() || null,
      verificationReviewedAt: new Date(),
      verificationReviewedBy: adminId,
      // A rejected driver can't stay online.
      ...(decision === "rejected" ? { isOnline: false } : {}),
    })
    .where(eq(riders.userId, riderId));
  await emit(db, { type: "rider.verification", riderId, actorId: adminId, data: { status: decision, note: note?.trim() ?? null } });
  if (decision === "rejected") await emit(db, { type: "rider.online", riderId, actorId: adminId, data: { isOnline: false, rejected: true } });

  await notify({
    userId: riderId,
    type: decision === "verified" ? "verification.approved" : "verification.rejected",
    title: decision === "verified" ? "You're approved to drive" : "Your application needs changes",
    body:
      decision === "verified"
        ? "Operations approved your documents. Go online and start accepting deliveries."
        : `Operations couldn't approve your application: ${note?.trim()}`,
    link: "/rider/verification",
    email: {
      subject: decision === "verified" ? "LogiPulse: your driver application is approved" : "LogiPulse: your driver application needs changes",
      intro:
        decision === "verified"
          ? `Hi ${r.name.split(" ")[0]}, your documents have been verified. You can go online in the LogiPulse rider app and start accepting deliveries.`
          : `Hi ${r.name.split(" ")[0]}, operations reviewed your application and couldn't approve it yet.\n\nReason: ${note?.trim()}\n\nOpen the Verification screen, correct it and submit again.`,
    },
    to: r.email,
  });
  return { id: riderId, status: decision };
}

/** The full application, for the operations review screen. */
export async function riderApplication(riderId: string) {
  const r = await loadRider(riderId);
  const docs = await db
    .select({ kind: riderDocuments.kind, bytes: riderDocuments.bytes, uploadedAt: riderDocuments.uploadedAt })
    .from(riderDocuments)
    .where(eq(riderDocuments.riderId, riderId));
  const uploaded = new Set(docs.map((d) => d.kind));
  const profile = toProfile(r);
  const missingFields = missingProfileFields(profile);
  return {
    rider: {
      id: riderId,
      name: r.name,
      email: r.email,
      phone: r.phone,
      accountStatus: r.accountStatus,
      status: r.status,
      note: r.note,
      submittedAt: r.submittedAt?.toISOString() ?? null,
      reviewedAt: r.reviewedAt?.toISOString() ?? null,
    },
    profile,
    missingFields,
    missingFieldLabels: missingFields.map((f) => PROFILE_FIELD_LABEL[f]),
    missingDocs: REQUIRED_DOCS.filter((k) => !uploaded.has(k)),
    licenseExpired: licenseExpired(r.licenseExpiry),
    licenseExpiringSoon: licenseExpiringSoon(r.licenseExpiry),
    documents: ALL_DOCS.filter((k) => uploaded.has(k)).map((k) => {
      const d = docs.find((x) => x.kind === k)!;
      return {
        kind: k,
        label: docLabel(k),
        bytes: d.bytes,
        url: `/api/admin/riders/${riderId}/documents/${k}`,
        uploadedAt: d.uploadedAt.toISOString(),
      };
    }),
  };
}

/**
 * The gate used by "go online" and "accept a delivery". Enforced in the API layer, so it holds
 * whether the request comes from our UI or from curl.
 */
export async function assertEligibleToWork(riderId: string, action: string) {
  const [r] = await db
    .select({
      status: riders.verificationStatus,
      licenseExpiry: riders.licenseExpiry,
      accountStatus: users.status,
    })
    .from(riders)
    .innerJoin(users, eq(users.id, riders.userId))
    .where(eq(riders.userId, riderId));
  if (!r) throw errors.notFound("Rider");
  if (r.accountStatus !== "active") throw errors.forbidden(`${action} This account is suspended. Contact LogiPulse operations.`);
  if (r.status !== "verified") {
    const why: Record<VerificationStatus, string> = {
      unverified: "Complete your driver profile and submit it for verification first.",
      pending: "Operations is still reviewing your application.",
      rejected: "Your application was rejected. Correct it and submit again.",
      verified: "",
    };
    throw errors.forbidden(`${action} ${why[r.status]}`);
  }
  if (licenseExpired(r.licenseExpiry)) {
    throw errors.forbidden(`${action} Your driving licence has expired. Upload a renewed one to continue.`);
  }
}

export async function countPendingVerifications() {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(riders)
    .where(eq(riders.verificationStatus, "pending"));
  return row?.n ?? 0;
}
