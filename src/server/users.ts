import "server-only";
import bcrypt from "bcryptjs";
import { count, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { riderDocuments, riders, users, type Role } from "@/db/schema";
import { HOME_BY_ROLE } from "@/lib/session";
import { REQUIRED_DOCS, licenseExpired, licenseExpiringSoon } from "@/lib/domain";
import { emit } from "./events";
import { errors } from "./http";
import { assertEligibleToWork } from "./verification";

export async function authenticate(email: string, password: string) {
  const [u] = await db
    .select()
    .from(users)
    .where(sql`lower(${users.email}) = ${email.toLowerCase().trim()}`)
    .limit(1);
  // Compare even when the user is missing so response time doesn't leak which emails exist.
  const ok = await bcrypt.compare(password, u?.passwordHash ?? "$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinva");
  if (!u || !ok) throw errors.unauthorized();
  if (u.status === "suspended") throw errors.forbidden("This account is suspended. Contact LogiPulse operations.");
  return u;
}

export async function register(input: {
  name: string;
  email: string;
  password: string;
  phone: string;
  role: Extract<Role, "customer" | "rider">;
  vehicle?: "bike" | "car" | "van";
  plate?: string;
}) {
  const [exists] = await db
    .select({ id: users.id })
    .from(users)
    .where(sql`lower(${users.email}) = ${input.email.toLowerCase().trim()}`);
  if (exists) throw errors.conflict("An account with this email already exists.");
  const passwordHash = await bcrypt.hash(input.password, 10);
  try {
    return await db.transaction(async (tx) => {
      const [u] = await tx
        .insert(users)
        .values({ name: input.name.trim(), email: input.email.trim().toLowerCase(), passwordHash, role: input.role, phone: input.phone })
        .returning();
      if (input.role === "rider") {
        await tx.insert(riders).values({ userId: u.id, vehicle: input.vehicle ?? "bike", plate: input.plate || null });
      }
      return u;
    });
  } catch (err) {
    // Two sign-ups racing past the check above: the unique index on lower(email) decides.
    if (isUniqueViolation(err)) throw errors.conflict("An account with this email already exists.");
    throw err;
  }
}

/** Postgres 23505, possibly wrapped by drizzle's query error as `cause`. */
function isUniqueViolation(err: unknown): boolean {
  for (let e = err as { code?: string; cause?: unknown } | undefined, depth = 0; e && depth < 4; e = e.cause as typeof e, depth++) {
    if (e.code === "23505") return true;
  }
  return false;
}

export async function getMe(id: string) {
  const [u] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      phone: users.phone,
      role: users.role,
      status: users.status,
      rider: {
        vehicle: riders.vehicle,
        plate: riders.plate,
        isOnline: riders.isOnline,
        lat: riders.lat,
        lng: riders.lng,
        rating: riders.rating,
        ratingCount: riders.ratingCount,
        completedCount: riders.completedCount,
        verificationStatus: riders.verificationStatus,
        verificationNote: riders.verificationNote,
        licenseExpiry: riders.licenseExpiry,
        legalName: riders.legalName,
      },
    })
    .from(users)
    .leftJoin(riders, eq(riders.userId, users.id))
    .where(eq(users.id, id));
  if (!u) throw errors.unauthorized();
  if (u.role !== "rider" || !u.rider) return { ...u, rider: null };
  // The shell and every rider screen branch on this, so it travels with `me`.
  const [{ n: uploaded }] = await db
    .select({ n: count() })
    .from(riderDocuments)
    .where(eq(riderDocuments.riderId, id));
  const expired = licenseExpired(u.rider.licenseExpiry);
  return {
    ...u,
    rider: {
      ...u.rider,
      // One flag the UI can trust: approved, not suspended, licence still valid.
      canWork: u.rider.verificationStatus === "verified" && u.status === "active" && !expired,
      licenseExpired: expired,
      licenseExpiringSoon: licenseExpiringSoon(u.rider.licenseExpiry),
      documentsUploaded: uploaded,
      documentsRequired: REQUIRED_DOCS.length,
    },
  };
}

/**
 * Where to send someone right after they sign in or sign up. A rider who still has a
 * document check outstanding lands on it, because nothing else on their side works yet.
 */
export async function homeAfterSignIn(user: { id: string; role: Role }) {
  if (user.role !== "rider") return HOME_BY_ROLE[user.role];
  const [r] = await db.select({ status: riders.verificationStatus }).from(riders).where(eq(riders.userId, user.id));
  return r && r.status !== "verified" ? "/rider/verification" : HOME_BY_ROLE.rider;
}

export async function setRiderOnline(riderId: string, isOnline: boolean) {
  if (isOnline) {
    const [u] = await db.select({ status: users.status }).from(users).where(eq(users.id, riderId));
    if (u?.status !== "active") throw errors.forbidden("This rider account is suspended.");
    await assertEligibleToWork(riderId, "You can't go online yet.");
  }
  await db.update(riders).set({ isOnline }).where(eq(riders.userId, riderId));
  await emit(db, { type: "rider.online", riderId, actorId: riderId, data: { isOnline } });
}

export async function setRiderLocation(riderId: string, lat: number, lng: number) {
  await db.update(riders).set({ lat, lng, locationAt: new Date() }).where(eq(riders.userId, riderId));
}

export async function setUserStatus(id: string, status: "active" | "suspended", actorId: string) {
  if (id === actorId) throw errors.badRequest("You can't suspend your own account.");
  const [target] = await db.select({ role: users.role }).from(users).where(eq(users.id, id));
  if (!target) throw errors.notFound("User");
  if (target.role === "admin") throw errors.forbidden("Admins can't be suspended here.");
  const [u] = await db.update(users).set({ status, updatedAt: new Date() }).where(eq(users.id, id)).returning();
  if (u.role === "rider" && status === "suspended") {
    await db.update(riders).set({ isOnline: false }).where(eq(riders.userId, id));
    // Tell the rider's open dashboard (and ops) right away instead of on the next poll.
    await emit(db, { type: "rider.online", riderId: id, actorId: id, data: { isOnline: false, suspended: true, by: actorId } });
  }
  return { id: u.id, status: u.status };
}
