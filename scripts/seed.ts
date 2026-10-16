/**
 * Demo data for Karachi: one admin, customers, riders spread across the city,
 * a week of delivered history (for analytics) and a live pool of open requests.
 * Idempotent: wipes app tables first. Run with `npm run db:seed`.
 */
import bcrypt from "bcryptjs";
import { eq, sql } from "drizzle-orm";
import { assertLogiPulseDatabase, connect } from "./db";
import * as s from "../src/db/schema";
import { AREAS, haversineKm } from "../src/lib/geo";
import { blendedRating, quoteFare, REQUIRED_DOCS } from "../src/lib/domain";
import { documentPng, type PlaceholderKind } from "./placeholder-image";
import { cloudinaryEnabled, uploadDocument } from "../src/server/cloudinary";

const { db, pool } = connect();
const connection = pool;
const PASSWORD = "demo1234";

let seed = 42;
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const pick = <T,>(a: readonly T[]) => a[Math.floor(rand() * a.length)];
const jitter = (v: number, km: number) => v + ((rand() - 0.5) * 2 * km) / 111;
const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000);
const otp = () => String(1000 + Math.floor(rand() * 9000));

const CUSTOMERS = [
  ["Sana Mirza", "customer@logipulse.pk", "+92 321 4567812"],
  ["Hassan Raza", "hassan@logipulse.pk", "+92 300 2231190"],
  ["Mehwish Iqbal", "mehwish@logipulse.pk", "+92 333 9081123"],
  ["Omer Farooq", "omer@logipulse.pk", "+92 345 7712093"],
  ["Rabia Siddiqui", "rabia@logipulse.pk", "+92 312 6650021"],
  ["Taha Ansari", "taha@logipulse.pk", "+92 301 8890142"],
  ["Noor Fatima", "noor@logipulse.pk", "+92 322 1029384"],
  ["Ali Haider", "ali@logipulse.pk", "+92 331 5562017"],
] as const;

const RIDERS = [
  // name, email, phone, vehicle, plate, home area, online, verification
  ["Kamran Ali", "rider@logipulse.pk", "+92 300 1112233", "bike", "KHI-4821", "Saddar", true, "verified"],
  ["Shahzaib Khan", "rider2@logipulse.pk", "+92 302 4412290", "bike", "KHI-1937", "Tariq Road", true, "verified"],
  ["Imran Baloch", "imran@logipulse.pk", "+92 313 7781223", "bike", "KHI-7710", "Clifton Block 5", true, "verified"],
  ["Waqas Abbasi", "waqas@logipulse.pk", "+92 314 2219034", "car", "BXR-221", "Gulshan-e-Iqbal Block 13", true, "verified"],
  ["Junaid Shah", "junaid@logipulse.pk", "+92 315 6612398", "bike", "KHI-3305", "DHA Phase 6", true, "verified"],
  ["Adeel Mughal", "adeel@logipulse.pk", "+92 316 9900112", "van", "LZT-908", "Korangi Industrial Area", true, "verified"],
  ["Fahad Qureshi", "fahad@logipulse.pk", "+92 317 4456120", "bike", "KHI-5582", "North Nazimabad Block H", false, "verified"],
  ["Zeeshan Memon", "zeeshan@logipulse.pk", "+92 318 3321450", "bike", "KHI-6619", "PECHS Block 2", true, "verified"],
  ["Asad Jamil", "asad@logipulse.pk", "+92 319 7001234", "car", "BKS-117", "Bahadurabad", false, "verified"],
  ["Rizwan Butt", "rizwan@logipulse.pk", "+92 320 5559012", "bike", "KHI-2048", "Gulistan-e-Johar", true, "verified"],
  // Waiting on operations: the document review demo starts here.
  ["Nadeem Akhtar", "nadeem@logipulse.pk", "+92 323 8812765", "bike", "KHI-9054", "FB Area Block 16", false, "pending"],
  ["Sohail Ahmed", "sohail@logipulse.pk", "+92 324 6620981", "bike", "KHI-1176", "II Chundrigar Road", true, "verified"],
  ["Bilal Shaikh", "bilal.rider@logipulse.pk", "+92 325 1190334", "car", "AVR-640", "North Nazimabad Block H", false, "pending"],
  ["Shoaib Lakhani", "shoaib.rider@logipulse.pk", "+92 326 7781002", "bike", "KHI-8830", "II Chundrigar Road", false, "rejected"],
  ["Danish Vohra", "danish.rider@logipulse.pk", "+92 327 4420918", "bike", "KHI-2214", "Malir Cantt", false, "unverified"],
] as const;

/** Indices of riders who are cleared to work; only they appear in delivered history. */
const VERIFIED_IDX = RIDERS.flatMap((r, i) => (r[7] === "verified" ? [i] : []));

/** Vehicle details per rider index, so seeded profiles look like real applications. */
const VEHICLES: Record<string, [string, string, string][]> = {
  bike: [["Honda", "CD 70", "Red"], ["Honda", "CG 125", "Black"], ["Yamaha", "YBR 125", "Blue"], ["Suzuki", "GS 150", "Silver"], ["United", "US 70", "Green"]],
  car: [["Suzuki", "Alto", "White"], ["Toyota", "Corolla", "Silver"], ["Honda", "City", "Grey"]],
  van: [["Suzuki", "Bolan", "White"], ["Toyota", "Hiace", "Blue"]],
};

const RATING_COMMENTS = [
  "Called before arriving, parcel was spotless.",
  "Very polite and quick.",
  "Found the gate without any trouble.",
  "A bit late but kept me updated the whole time.",
  "Handled a fragile box carefully.",
  null,
  null,
  null,
  null,
];

const RECIPIENTS = ["Hamza Qureshi", "Mahnoor Siddiqui", "Bilal Ahmed", "Areeba Khan", "Usman Tariq", "Zainab Raza", "Faizan Sheikh", "Hira Baig", "Saad Memon", "Iqra Javed"];
const NOTES = ["Documents, keep flat", "Fragile: glass bottles", "Call on arrival, gate 2", "Leave with security guard", "Birthday cake, keep upright", "Laptop charger", null, null, null];

async function main() {
  await assertLogiPulseDatabase(connection, { needSchema: true });
  console.log("Seeding LogiPulse demo data...");
  await db.execute(sql`truncate table messages, order_events, ratings, notifications, device_tokens, idempotency_keys, orders, rider_documents, riders, users, settings restart identity cascade`);

  const hash = await bcrypt.hash(PASSWORD, 10);
  const [admin] = await db
    .insert(s.users)
    .values({ name: "Ayesha Rahman", email: "admin@logipulse.pk", passwordHash: hash, role: "admin", phone: "+92 300 0000001" })
    .returning();

  const customers = await db
    .insert(s.users)
    .values(CUSTOMERS.map(([name, email, phone]) => ({ name, email, phone, passwordHash: hash, role: "customer" as const })))
    .returning();

  const riderUsers = await db
    .insert(s.users)
    .values(RIDERS.map(([name, email, phone]) => ({ name, email, phone, passwordHash: hash, role: "rider" as const })))
    .returning();

  await db.insert(s.riders).values(
    RIDERS.map((r, i) => {
      const area = AREAS.find((a) => a.name === r[5])!;
      const verification = r[7] as s.VerificationStatus;
      const reviewed = verification === "verified" || verification === "rejected";
      const fleet = VEHICLES[r[3]];
      const [make, model, colour] = fleet[i % fleet.length];
      // The newest applicant has filled in nothing yet: that is the "profile incomplete" state.
      const hasProfile = verification !== "unverified";
      return {
        userId: riderUsers[i].id,
        vehicle: r[3],
        plate: r[4],
        legalName: hasProfile ? r[0] : null,
        cnicNumber: hasProfile ? `4${2 + (i % 5)}${100 + i}-${1000000 + i * 7919}-${i % 9}` : null,
        licenseNumber: hasProfile ? `KHI-DL-${200000 + i * 137}` : null,
        // One licence expires soon, so the "expiring" warning has something to show.
        licenseExpiry: hasProfile ? new Date(Date.now() + (i === 5 ? 18 : 240 + i * 21) * 86_400_000).toISOString().slice(0, 10) : null,
        vehicleMake: hasProfile ? make : null,
        vehicleModel: hasProfile ? model : null,
        vehicleColor: hasProfile ? colour : null,
        vehicleYear: hasProfile ? 2014 + (i % 10) : null,
        profileUpdatedAt: hasProfile ? minutesAgo(60 * 24 * 4) : null,
        // Only a verified rider can be online, exactly as the server enforces it.
        isOnline: verification === "verified" ? r[6] : false,
        lat: i < 2 ? area.lat : jitter(area.lat, 0.8),
        lng: i < 2 ? area.lng : jitter(area.lng, 0.8),
        locationAt: new Date(),
        rating: Math.round((4.5 + rand() * 0.5) * 10) / 10,
        ratingCount: 0,
        completedCount: 0,
        verificationStatus: verification,
        verificationNote: verification === "rejected" ? "The number plate in the vehicle photo isn't readable. Please take it again in daylight." : null,
        verificationSubmittedAt: verification === "unverified" ? null : minutesAgo(verification === "pending" ? 6 + i : 60 * 24 * 3),
        verificationReviewedAt: reviewed ? minutesAgo(60 * 24 * 3 - 30) : null,
        verificationReviewedBy: reviewed ? admin.id : null,
      };
    }),
  );

  // Documents live in Cloudinary as private assets. Seeding uploads real placeholder images
  // so the operations review screen has something to open; without credentials it is skipped
  // and those riders simply look like drivers who have not uploaded yet.
  const docRows: (typeof s.riderDocuments.$inferInsert)[] = [];
  if (cloudinaryEnabled()) {
    const uploads = RIDERS.flatMap((r, i) => {
      const verification = r[7] as s.VerificationStatus;
      if (verification === "unverified") return [];
      return [...REQUIRED_DOCS, ...(i % 3 === 0 ? (["vehicle_registration"] as s.DocumentKind[]) : [])].map((kind, k) => ({
        riderId: riderUsers[i].id,
        kind,
        tint: (i % 3) * 6 - 6,
        uploadedAt: minutesAgo(10 + i + k),
      }));
    });
    process.stdout.write(`Uploading ${uploads.length} placeholder documents to Cloudinary`);
    // Sequential batches: a seed should not open 90 sockets at once.
    for (let i = 0; i < uploads.length; i += 6) {
      const batch = await Promise.all(
        uploads.slice(i, i + 6).map(async (u) => {
          const asset = await uploadDocument({
            data: Buffer.from(documentPng(u.kind as PlaceholderKind, u.tint), "base64"),
            mime: "image/png",
            publicId: `${u.riderId}/${u.kind}`,
          });
          return { riderId: u.riderId, kind: u.kind, publicId: asset.publicId, format: asset.format, bytes: asset.bytes, width: asset.width, height: asset.height, uploadedAt: u.uploadedAt };
        }),
      );
      docRows.push(...batch);
      process.stdout.write(".");
    }
    process.stdout.write("\n");
    for (let i = 0; i < docRows.length; i += 20) await db.insert(s.riderDocuments).values(docRows.slice(i, i + 20));
  } else {
    console.log("CLOUDINARY_* not set: skipping document uploads (riders will show as having uploaded nothing).");
  }

  type NewOrder = typeof s.orders.$inferInsert;
  type Plan = { order: NewOrder; events: { type: string; at: Date; actor?: string; data: Record<string, unknown> }[] };
  const plans: Plan[] = [];

  function makeOrder(opts: {
    createdMinAgo: number;
    status: s.OrderStatus;
    priority: s.Priority;
    riderIdx?: number;
    customerIdx?: number;
    from?: (typeof AREAS)[number];
    tight?: boolean;
  }): Plan {
    const from = opts.from ?? pick(AREAS);
    let to = pick(AREAS);
    if (to.name === from.name) to = AREAS[(AREAS.indexOf(to) + 5) % AREAS.length];
    const pickup = { lat: jitter(from.lat, opts.tight ? 0.6 : 1.2), lng: jitter(from.lng, opts.tight ? 0.6 : 1.2) };
    const drop = { lat: jitter(to.lat, 0.9), lng: jitter(to.lng, 0.9) };
    const distanceKm = Math.round(haversineKm(pickup, drop) * 100) / 100;
    const size = pick(["S", "S", "M", "M", "L"] as const);
    const customer = customers[opts.customerIdx ?? Math.floor(rand() * customers.length)];
    const rider = opts.riderIdx != null ? riderUsers[opts.riderIdx] : undefined;
    const created = minutesAgo(opts.createdMinAgo);
    const acceptedAt = opts.status !== "PENDING" && rider ? new Date(created.getTime() + (2 + rand() * 6) * 60_000) : null;
    const pickedUpAt = ["PICKED_UP", "IN_TRANSIT", "DELIVERED"].includes(opts.status) && acceptedAt ? new Date(acceptedAt.getTime() + (6 + rand() * 8) * 60_000) : null;
    const inTransitAt = ["IN_TRANSIT", "DELIVERED"].includes(opts.status) && pickedUpAt ? new Date(pickedUpAt.getTime() + 60_000) : null;
    const deliveredAt = opts.status === "DELIVERED" && inTransitAt ? new Date(inTransitAt.getTime() + (distanceKm * 2.6 + 4) * 60_000) : null;
    const cancelledAt = opts.status === "CANCELLED" ? new Date(created.getTime() + 4 * 60_000) : null;
    const fare = quoteFare({ distanceKm, size, priority: opts.priority, surge: 1 });

    const events: Plan["events"] = [{ type: "order.created", at: created, actor: customer.id, data: { status: "PENDING", priority: opts.priority, fare, distanceKm } }];
    if (acceptedAt) events.push({ type: "order.accepted", at: acceptedAt, actor: rider!.id, data: { status: "ACCEPTED", priority: opts.priority, riderName: rider!.name } });
    if (pickedUpAt) events.push({ type: "order.status", at: pickedUpAt, actor: rider!.id, data: { from: "ACCEPTED", status: "PICKED_UP", priority: opts.priority } });
    if (inTransitAt) events.push({ type: "order.status", at: inTransitAt, actor: rider!.id, data: { from: "PICKED_UP", status: "IN_TRANSIT", priority: opts.priority } });
    if (deliveredAt) events.push({ type: "order.status", at: deliveredAt, actor: rider!.id, data: { from: "IN_TRANSIT", status: "DELIVERED", priority: opts.priority } });
    if (cancelledAt) events.push({ type: "order.cancelled", at: cancelledAt, actor: customer.id, data: { from: "PENDING", status: "CANCELLED", by: "customer", priority: opts.priority } });

    return {
      order: {
        customerId: customer.id,
        riderId: opts.status === "PENDING" || opts.status === "CANCELLED" ? null : rider!.id,
        status: opts.status,
        priority: opts.priority,
        pickupAddress: `${from.name}, Karachi`,
        pickupLat: pickup.lat,
        pickupLng: pickup.lng,
        dropAddress: `${to.name}, Karachi`,
        dropLat: drop.lat,
        dropLng: drop.lng,
        packageSize: size,
        weightKg: Math.round((size === "S" ? 0.4 + rand() * 2 : size === "M" ? 2 + rand() * 5 : 6 + rand() * 12) * 10) / 10,
        notes: pick(NOTES),
        recipientName: pick(RECIPIENTS),
        recipientPhone: `+92 3${10 + Math.floor(rand() * 40)} ${1000000 + Math.floor(rand() * 8999999)}`,
        distanceKm,
        fare,
        surge: 1,
        deliveryOtp: otp(),
        createdAt: created,
        updatedAt: deliveredAt ?? cancelledAt ?? inTransitAt ?? pickedUpAt ?? acceptedAt ?? created,
        acceptedAt,
        pickedUpAt,
        inTransitAt,
        deliveredAt,
        cancelledAt,
        cancelReason: cancelledAt ? "Changed my mind" : null,
        version: events.length - 1,
      },
      events,
    };
  }

  // A week of history, weighted towards recent hours so the hourly chart has shape.
  for (let i = 0; i < 90; i++) {
    const ago = i < 30 ? 30 + rand() * 11 * 60 : 12 * 60 + rand() * 6 * 24 * 60;
    const status = rand() < 0.08 ? "CANCELLED" : "DELIVERED";
    const priority = pick(["NORMAL", "NORMAL", "NORMAL", "NORMAL", "HIGH", "HIGH", "URGENT"] as const);
    plans.push(makeOrder({ createdMinAgo: ago, status, priority, riderIdx: pick(VERIFIED_IDX) }));
  }
  // Demo rider Kamran: a couple of delivered jobs today for earnings.
  for (let i = 0; i < 4; i++) plans.push(makeOrder({ createdMinAgo: 60 + i * 70, status: "DELIVERED", priority: "NORMAL", riderIdx: 0 }));
  // Demo customer Sana: past deliveries.
  for (let i = 0; i < 3; i++) plans.push(makeOrder({ createdMinAgo: 300 + i * 900, status: "DELIVERED", priority: i === 1 ? "HIGH" : "NORMAL", riderIdx: 3 + i, customerIdx: 0 }));

  // In-flight jobs with other riders.
  plans.push(makeOrder({ createdMinAgo: 22, status: "IN_TRANSIT", priority: "URGENT", riderIdx: 2 }));
  plans.push(makeOrder({ createdMinAgo: 18, status: "PICKED_UP", priority: "HIGH", riderIdx: 3 }));
  plans.push(makeOrder({ createdMinAgo: 9, status: "ACCEPTED", priority: "NORMAL", riderIdx: 4 }));
  plans.push(makeOrder({ createdMinAgo: 35, status: "IN_TRANSIT", priority: "NORMAL", riderIdx: 7 }));
  plans.push(makeOrder({ createdMinAgo: 14, status: "ACCEPTED", priority: "HIGH", riderIdx: 11, customerIdx: 0 }));

  // Open request pool around central Karachi so the demo rider (Saddar) sees a ranked list.
  const near = ["Saddar", "II Chundrigar Road", "PECHS Block 2", "Tariq Road", "Shahrah-e-Faisal, Nursery", "Clifton Block 5", "Bahadurabad", "Karachi Port Trust", "Defence Phase 2 Ext", "Gulshan-e-Iqbal Block 13", "DHA Phase 6", "North Nazimabad Block H"];
  const pool: [number, s.Priority][] = [[1, "NORMAL"], [3, "URGENT"], [5, "HIGH"], [2, "NORMAL"], [7, "NORMAL"], [4, "HIGH"], [6, "NORMAL"], [9, "URGENT"], [3, "NORMAL"], [8, "NORMAL"], [11, "HIGH"], [2, "NORMAL"]];
  near.forEach((name, i) => {
    plans.push(
      makeOrder({ createdMinAgo: pool[i][0], status: "PENDING", priority: pool[i][1], from: AREAS.find((a) => a.name === name)!, tight: true }),
    );
  });

  plans.sort((a, b) => a.order.createdAt!.getTime() - b.order.createdAt!.getTime());
  const inserted = await db.insert(s.orders).values(plans.map((p) => p.order)).returning({ id: s.orders.id, customerId: s.orders.customerId, riderId: s.orders.riderId });

  const allEvents = plans
    .flatMap((p, i) =>
      p.events.map((e) => ({
        orderId: inserted[i].id,
        type: e.type,
        actorId: e.actor ?? null,
        customerId: inserted[i].customerId,
        riderId: inserted[i].riderId,
        data: e.data,
        createdAt: e.at,
      })),
    )
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  for (let i = 0; i < allEvents.length; i += 200) await db.insert(s.orderEvents).values(allEvents.slice(i, i + 200));

  // Completed counts from history.
  await db.execute(sql`update riders r set completed_count = 140 + (select count(*) from orders o where o.rider_id = r.user_id and o.status = 'DELIVERED')`);

  // Customer ratings on past deliveries, so riders carry a real average. Two of the demo
  // customer's three deliveries stay unrated, so the rating prompt is visible in the demo.
  const deliveredRows = await db.execute<{ id: number; customer_id: string; rider_id: string; delivered_at: string | Date }>(
    sql`select id, customer_id, rider_id, delivered_at from orders where status = 'DELIVERED' and rider_id is not null order by id`,
  );
  const ratingRows = deliveredRows.rows
    .filter((o) => (o.customer_id === customers[0].id ? rand() < 0.34 : rand() < 0.72))
    .map((o) => {
      const at = new Date(new Date(o.delivered_at).getTime() + 4 * 60_000);
      return {
        orderId: o.id,
        customerId: o.customer_id,
        riderId: o.rider_id,
        // Mostly happy, with enough spread that the breakdown chart has shape.
        stars: rand() < 0.68 ? 5 : rand() < 0.75 ? 4 : rand() < 0.6 ? 3 : 2,
        comment: pick(RATING_COMMENTS),
        createdAt: at,
        updatedAt: at,
      };
    });
  for (let i = 0; i < ratingRows.length; i += 100) await db.insert(s.ratings).values(ratingRows.slice(i, i + 100));

  // Published averages are derived, never typed in: same formula the rating endpoint uses.
  const totals = new Map<string, { sum: number; n: number }>();
  for (const r of ratingRows) {
    const t = totals.get(r.riderId) ?? { sum: 0, n: 0 };
    t.sum += r.stars;
    t.n += 1;
    totals.set(r.riderId, t);
  }
  for (const [riderId, t] of totals) {
    await db
      .update(s.riders)
      .set({ rating: blendedRating(t.sum, t.n), ratingCount: t.n })
      .where(eq(s.riders.userId, riderId));
  }

  // A short conversation on Sana's active order.
  const sanaActive = plans.findIndex((p) => p.order.customerId === customers[0].id && p.order.status === "ACCEPTED");
  if (sanaActive >= 0) {
    const o = inserted[sanaActive];
    await db.insert(s.messages).values([
      { orderId: o.id, kind: "system", body: `${riderUsers[11].name} accepted your order and is heading to pickup.`, createdAt: minutesAgo(10) },
      { orderId: o.id, senderId: riderUsers[11].id, body: "Assalam o Alaikum, 5 minutes mein pohanch raha hoon.", createdAt: minutesAgo(9), readAt: minutesAgo(8) },
      { orderId: o.id, senderId: customers[0].id, body: "Walaikum Assalam. Gate 2 se aaiye ga, guard ko bata diya hai.", createdAt: minutesAgo(8), readAt: minutesAgo(7) },
    ]);
  }

  console.log(
    `Seeded: 1 admin, ${customers.length} customers, ${riderUsers.length} riders (${RIDERS.filter((r) => r[7] === "pending").length} awaiting a document check), ` +
      `${docRows.length} documents, ${plans.length} orders, ${ratingRows.length} ratings, ${allEvents.length} events.`,
  );
  console.log(`Demo logins (password "${PASSWORD}"): customer@logipulse.pk, rider@logipulse.pk, rider2@logipulse.pk, admin@logipulse.pk`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
