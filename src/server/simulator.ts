import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { users, type Priority } from "@/db/schema";
import { AREAS } from "@/lib/geo";
import { createOrder } from "./orders";
import { errors } from "./http";

const RECIPIENTS = [
  "Hamza Qureshi", "Mahnoor Siddiqui", "Bilal Ahmed", "Areeba Khan", "Usman Tariq", "Zainab Raza",
  "Faizan Sheikh", "Hira Baig", "Saad Memon", "Iqra Javed", "Daniyal Hussain", "Laiba Farooq",
];
const NOTES = [
  "Documents, keep flat",
  "Fragile: glass bottles",
  "Call on arrival, gate 2",
  "Leave with security guard",
  "Lunch box, deliver before 1pm",
  "Laptop charger",
  "",
  "",
];

const jitter = (v: number, km: number) => v + ((Math.random() - 0.5) * 2 * km) / 111;

function pickPriority(mix: Record<Priority, number>): Priority {
  const total = mix.NORMAL + mix.HIGH + mix.URGENT || 1;
  let r = Math.random() * total;
  for (const p of ["URGENT", "HIGH", "NORMAL"] as Priority[]) {
    if ((r -= mix[p]) <= 0) return p;
  }
  return "NORMAL";
}

/**
 * Peak Hour Simulator: creates a burst of realistic requests from demo customers,
 * through the same createOrder path real customers use (pricing, events, live stream).
 */
export async function simulatePeak(count: number, mix: Record<Priority, number>, areaName?: string) {
  // Suspended accounts can't book, so one of them would abort the burst halfway through.
  const customers = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.role, "customer"), eq(users.status, "active")))
    .limit(50);
  if (!customers.length) throw errors.conflict("No active customers exist to simulate orders for.");
  const focus = areaName ? AREAS.find((a) => a.name === areaName) : undefined;
  const created: string[] = [];
  for (let i = 0; i < count; i++) {
    const from = focus && Math.random() < 0.7 ? focus : AREAS[Math.floor(Math.random() * AREAS.length)];
    let to = AREAS[Math.floor(Math.random() * AREAS.length)];
    if (to.name === from.name) to = AREAS[(AREAS.indexOf(to) + 3) % AREAS.length];
    const customer = customers[Math.floor(Math.random() * customers.length)];
    const priority = pickPriority(mix);
    const size = (["S", "S", "M", "M", "L"] as const)[Math.floor(Math.random() * 5)];
    const res = await createOrder(customer.id, {
      pickup: { address: from.name + ", Karachi", lat: jitter(from.lat, 1.2), lng: jitter(from.lng, 1.2) },
      drop: { address: to.name + ", Karachi", lat: jitter(to.lat, 1), lng: jitter(to.lng, 1) },
      packageSize: size,
      weightKg: Math.round((size === "S" ? 0.5 + Math.random() * 2 : size === "M" ? 2 + Math.random() * 6 : 6 + Math.random() * 14) * 10) / 10,
      notes: NOTES[Math.floor(Math.random() * NOTES.length)] || undefined,
      recipientName: RECIPIENTS[Math.floor(Math.random() * RECIPIENTS.length)],
      recipientPhone: `+92 3${Math.floor(10 + Math.random() * 40)} ${Math.floor(1000000 + Math.random() * 8999999)}`,
      priority,
    }, undefined, { system: true });
    created.push(res.code);
  }
  return { created: created.length, codes: created };
}
