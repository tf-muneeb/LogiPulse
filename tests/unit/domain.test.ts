import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ACTIVE_STATUSES,
  computeSurge,
  dispatchScore,
  OPEN_STATUSES,
  orderCode,
  parseOrderCode,
  PICKUP_SLA_MIN,
  PRICING,
  quoteFare,
  RIDER_ACTION_LABEL,
  RIDER_NEXT,
  SCORE_WEIGHTS,
  slaState,
  STATUSES,
  statusStep,
  trackingPath,
} from "@/lib/domain";

describe("order state machine", () => {
  it("walks PENDING → DELIVERED in order and cancelled is off the track", () => {
    assert.deepEqual(["PENDING", "ACCEPTED", "PICKED_UP", "IN_TRANSIT", "DELIVERED"].map((s) => statusStep(s as never)), [0, 1, 2, 3, 4]);
    assert.equal(statusStep("CANCELLED"), -1);
  });
  it("rider transitions only move one step forward and never out of a closed order", () => {
    assert.deepEqual(RIDER_NEXT, { ACCEPTED: "PICKED_UP", PICKED_UP: "IN_TRANSIT", IN_TRANSIT: "DELIVERED" });
    for (const s of ["PENDING", "DELIVERED", "CANCELLED"] as const) assert.equal(RIDER_NEXT[s], undefined);
    for (const s of Object.keys(RIDER_NEXT)) assert.ok(RIDER_ACTION_LABEL[s as keyof typeof RIDER_ACTION_LABEL], `label for ${s}`);
  });
  it("status groups are consistent", () => {
    assert.deepEqual(OPEN_STATUSES, ["PENDING", ...ACTIVE_STATUSES]);
    assert.equal(STATUSES.length, 6);
  });
});

describe("order codes", () => {
  it("round-trips ids", () => {
    for (const id of [1, 42, 999, 123456]) assert.equal(parseOrderCode(orderCode(id)), id);
  });
  it("accepts lower case, no dash, padding and bare ids", () => {
    assert.equal(parseOrderCode("lp-1042"), 42);
    assert.equal(parseOrderCode("LP1042"), 42);
    assert.equal(parseOrderCode("  LP-1042 "), 42);
    assert.equal(parseOrderCode("42"), 42);
  });
  it("rejects anything that cannot be an order id", () => {
    for (const bad of ["", "LP-", "LP-1000", "LP-999", "0", "-5", "1.5", "1e3", "abc", "LP-12a", "LP-99999999999", "99999999999", "2147483648"]) {
      assert.equal(parseOrderCode(bad), null, bad);
    }
    assert.equal(parseOrderCode("2147483647"), 2147483647);
  });
  it("tracking path url-encodes the key", () => {
    assert.equal(trackingPath("LP-1042", "a+b/c"), "/track/LP-1042?k=a%2Bb%2Fc");
  });
});

describe("pricing", () => {
  it("never charges less than the minimum fare", () => {
    assert.equal(quoteFare({ distanceKm: 0, size: "S", priority: "NORMAL", surge: 1 }), PRICING.minFare);
  });
  it("rounds to the nearest Rs 10", () => {
    for (const d of [1.3, 4.7, 9.99, 22]) assert.equal(quoteFare({ distanceKm: d, size: "M", priority: "HIGH", surge: 1.15 }) % 10, 0);
  });
  it("is monotonic in distance, size, priority and surge", () => {
    const f = (o: Partial<Parameters<typeof quoteFare>[0]>) => quoteFare({ distanceKm: 10, size: "S", priority: "NORMAL", surge: 1, ...o });
    assert.ok(f({ distanceKm: 20 }) > f({}));
    assert.ok(f({ size: "M" }) > f({}) && f({ size: "L" }) > f({ size: "M" }));
    assert.ok(f({ priority: "HIGH" }) > f({}) && f({ priority: "URGENT" }) > f({ priority: "HIGH" }));
    assert.ok(f({ surge: 1.5 }) > f({}));
  });
  it("matches the documented formula", () => {
    const raw = (120 + 38 * 5 * 1.32 + 70) * 1.25 * 1;
    assert.equal(quoteFare({ distanceKm: 5, size: "M", priority: "HIGH", surge: 1 }), Math.round(raw / 10) * 10);
  });
});

describe("surge", () => {
  it("is off while supply keeps up", () => {
    assert.equal(computeSurge(0, 0), 1);
    assert.equal(computeSurge(12, 10), 1);
  });
  it("rises with demand, in 0.05 steps, capped at 1.8", () => {
    const s = computeSurge(30, 10);
    assert.ok(s > 1 && s <= 1.8);
    assert.equal(Math.round(s * 20), s * 20);
    assert.equal(computeSurge(10_000, 1), 1.8);
  });
  it("treats zero riders as one (no division by zero)", () => {
    assert.ok(Number.isFinite(computeSurge(5, 0)));
  });
});

describe("dispatch score", () => {
  it("stays within 0..100 and sums its parts (±rounding)", () => {
    for (const [d, p, w] of [[0, "URGENT", 999], [100, "NORMAL", 0], [3, "HIGH", 10]] as const) {
      const s = dispatchScore(d, p, w);
      assert.ok(s.total >= 0 && s.total <= 100, JSON.stringify(s));
      assert.ok(Math.abs(s.total - (s.distance + s.priority + s.wait)) <= 1);
    }
    assert.equal(dispatchScore(0, "URGENT", 25).total, 100);
  });
  it("prefers closer, more urgent and longer-waiting requests", () => {
    assert.ok(dispatchScore(1, "NORMAL", 0).total > dispatchScore(5, "NORMAL", 0).total);
    assert.ok(dispatchScore(2, "URGENT", 0).total > dispatchScore(2, "HIGH", 0).total);
    assert.ok(dispatchScore(2, "HIGH", 0).total > dispatchScore(2, "NORMAL", 0).total);
    assert.ok(dispatchScore(2, "NORMAL", 20).total > dispatchScore(2, "NORMAL", 1).total);
  });
  it("lets an urgent request a little further away beat a normal one next door", () => {
    assert.ok(dispatchScore(2.5, "URGENT", 0).total > dispatchScore(0.3, "NORMAL", 0).total);
  });
  it("weights sum to 1", () => {
    assert.equal(SCORE_WEIGHTS.distance + SCORE_WEIGHTS.priority + SCORE_WEIGHTS.wait, 1);
  });
});

describe("pickup SLA", () => {
  it("is ok below 70%, at risk from 70%, breached at the target", () => {
    for (const p of ["NORMAL", "HIGH", "URGENT"] as const) {
      const t = PICKUP_SLA_MIN[p];
      assert.equal(slaState(p, 0), "ok");
      assert.equal(slaState(p, t * 0.69), "ok");
      assert.equal(slaState(p, t * 0.7), "risk");
      assert.equal(slaState(p, t), "breached");
    }
  });
  it("tightens with priority", () => {
    assert.ok(PICKUP_SLA_MIN.URGENT < PICKUP_SLA_MIN.HIGH && PICKUP_SLA_MIN.HIGH < PICKUP_SLA_MIN.NORMAL);
  });
});
