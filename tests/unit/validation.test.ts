import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  adminOrdersZ,
  advanceZ,
  assignZ,
  createOrderZ,
  loginZ,
  messageZ,
  nearbyZ,
  quoteZ,
  signupZ,
  simulateZ,
  uuidZ,
} from "@/lib/validation";

const order = {
  pickup: { address: "Saddar, Karachi", lat: 24.8556, lng: 67.0236 },
  drop: { address: "Clifton Block 5, Karachi", lat: 24.8138, lng: 67.03 },
  packageSize: "S",
  weightKg: 1.2,
  recipientName: "Test Person",
  recipientPhone: "+92 300 1234567",
};
const ok = (schema: { safeParse: (v: unknown) => { success: boolean } }, v: unknown) => assert.ok(schema.safeParse(v).success, JSON.stringify(v));
const bad = (schema: { safeParse: (v: unknown) => { success: boolean } }, v: unknown) => assert.ok(!schema.safeParse(v).success, JSON.stringify(v));

describe("auth input", () => {
  it("login trims and requires a real email and any password", () => {
    assert.equal(loginZ.parse({ email: "  a@b.pk ", password: "x" }).email, "a@b.pk");
    bad(loginZ, { email: "nope", password: "x" });
    bad(loginZ, { email: "a@b.pk", password: "" });
    bad(loginZ, {});
  });
  it("signup enforces name, password length, phone format and allowed roles", () => {
    const base = { name: "Ali Raza", email: "ali@x.pk", password: "longenough", phone: "+92 300 1234567", role: "customer" };
    ok(signupZ, base);
    ok(signupZ, { ...base, role: "rider", vehicle: "van", plate: "KHI-1" });
    bad(signupZ, { ...base, name: "A" });
    bad(signupZ, { ...base, password: "short" });
    bad(signupZ, { ...base, password: "x".repeat(101) });
    bad(signupZ, { ...base, phone: "12345" });
    bad(signupZ, { ...base, phone: "call me maybe" });
    bad(signupZ, { ...base, role: "admin" }); // nobody can self-register as operations
    bad(signupZ, { ...base, vehicle: "plane" });
  });
});

describe("booking input", () => {
  it("accepts a valid order and defaults priority to NORMAL", () => {
    assert.equal(createOrderZ.parse(order).priority, "NORMAL");
  });
  it("coerces numeric strings (form posts)", () => {
    const p = createOrderZ.parse({ ...order, weightKg: "2.5", pickup: { ...order.pickup, lat: "24.8" } });
    assert.equal(p.weightKg, 2.5);
    assert.equal(p.pickup.lat, 24.8);
  });
  it("rejects out-of-range coordinates, weights and long text", () => {
    bad(createOrderZ, { ...order, pickup: { ...order.pickup, lat: 91 } });
    bad(createOrderZ, { ...order, drop: { ...order.drop, lng: -181 } });
    bad(createOrderZ, { ...order, pickup: { ...order.pickup, lat: "abc" } });
    bad(createOrderZ, { ...order, weightKg: 0 });
    bad(createOrderZ, { ...order, weightKg: 51 });
    bad(createOrderZ, { ...order, notes: "x".repeat(401) });
    bad(createOrderZ, { ...order, recipientName: " A " });
    bad(createOrderZ, { ...order, pickup: { ...order.pickup, address: "ab" } });
    bad(createOrderZ, { ...order, packageSize: "XL" });
    bad(createOrderZ, { ...order, priority: "LOW" });
  });
  it("quote requires both points and a priority", () => {
    ok(quoteZ, { pickup: order.pickup, drop: order.drop, packageSize: "M", priority: "URGENT" });
    bad(quoteZ, { pickup: order.pickup, packageSize: "M", priority: "URGENT" });
  });
});

describe("rider and admin input", () => {
  it("nearby has sane defaults and bounds", () => {
    assert.deepEqual(nearbyZ.parse({ lat: "24.8", lng: "67" }), { lat: 24.8, lng: 67, radius: 8, priority: "ALL", sort: "smart", limit: 40 });
    bad(nearbyZ, { lat: 24, lng: 67, radius: 0 });
    bad(nearbyZ, { lat: 24, lng: 67, radius: 51 });
    bad(nearbyZ, { lat: 24, lng: 67, sort: "random" });
    bad(nearbyZ, { lat: 24, lng: 67, limit: 101 });
  });
  it("riders can only request forward transitions", () => {
    ok(advanceZ, { to: "PICKED_UP" });
    bad(advanceZ, { to: "CANCELLED" });
    bad(advanceZ, { to: "PENDING" });
    bad(advanceZ, { to: "DELIVERED", otp: "1234567" });
  });
  it("messages are trimmed, non-empty and bounded", () => {
    assert.equal(messageZ.parse({ body: "  hi  " }).body, "hi");
    bad(messageZ, { body: "   " });
    bad(messageZ, { body: "x".repeat(1001) });
  });
  it("admin filters and simulator are bounded", () => {
    assert.deepEqual(adminOrdersZ.parse({}), { status: "ALL", priority: "ALL", page: 1, pageSize: 25 });
    bad(adminOrdersZ, { page: 0 });
    bad(adminOrdersZ, { pageSize: 500 });
    bad(adminOrdersZ, { status: "LOST" });
    ok(simulateZ, { count: 60, mix: { NORMAL: 1, HIGH: 0, URGENT: 0 } });
    bad(simulateZ, { count: 61, mix: { NORMAL: 1, HIGH: 0, URGENT: 0 } });
    bad(simulateZ, { count: 0, mix: { NORMAL: 1, HIGH: 0, URGENT: 0 } });
    bad(simulateZ, { count: 5, mix: { NORMAL: -1, HIGH: 0, URGENT: 0 } });
  });
  it("ids are real uuids", () => {
    ok(uuidZ, "3f1c2a4e-9b7d-4c1e-8f2a-1b2c3d4e5f60");
    bad(uuidZ, "1");
    bad(assignZ, { riderId: "' or 1=1 --" });
  });
});
