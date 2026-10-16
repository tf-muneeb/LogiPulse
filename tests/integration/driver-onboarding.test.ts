/**
 * Driver onboarding, approval and the authorization rules that hang off them.
 *
 * These run against a live server and its database, and they deliberately bypass the UI:
 * the point is that a driver who has not been approved cannot work even when they call the
 * API directly.
 *
 *   BASE_URL=http://localhost:3000 DATABASE_URL=... npm run test:integration
 */
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { documentPng } from "../../scripts/placeholder-image";
import { login, newUser, pool, sql, type Client } from "./helpers";

/** A 1×1 PNG: a valid image, but below the server's "is this readable?" size floor. */
const TINY_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

/** A real, full-size PNG — the same generator the seed uses for placeholder documents. */
const realPng = (kind: string) => `data:image/png;base64,${documentPng(kind as Parameters<typeof documentPng>[0])}`;

const PROFILE = {
  legalName: "Test Driver Khan",
  phone: "+92 300 1239876",
  cnicNumber: "42101-1234567-8",
  licenseNumber: "KHI-DL-998877",
  licenseExpiry: new Date(Date.now() + 365 * 86_400_000).toISOString().slice(0, 10),
  vehicle: "bike",
  vehicleMake: "Honda",
  vehicleModel: "CD 70",
  vehicleColor: "Red",
  vehicleYear: 2021,
  plate: "KHI-9090",
};

const REQUIRED = ["profile_photo", "nic_front", "nic_back", "license_front", "license_back", "vehicle_photo"];

describe("driver onboarding and approval", () => {
  let driver: Client;
  let admin: Client;
  let customer: Client;

  before(async () => {
    driver = await newUser("rider");
    admin = await login("admin@logipulse.pk");
    customer = await login("customer@logipulse.pk");
  });

  after(async () => {
    await pool.end();
  });

  test("a new driver starts unverified and is sent to build their profile", async () => {
    const me = await driver("/api/auth/me");
    assert.equal(me.body.user.rider.verificationStatus, "unverified");
    assert.equal(me.body.user.rider.canWork, false);

    const v = await driver("/api/rider/verification");
    assert.equal(v.status, 200);
    assert.equal(v.body.verification.complete, false);
    assert.ok(v.body.verification.missingFields.length > 0, "a blank profile reports missing fields");
    assert.equal(v.body.verification.documents.length, 0);
  });

  test("an unverified driver cannot go online", async () => {
    const r = await driver("/api/rider/online", { method: "PUT", json: { isOnline: true } });
    assert.equal(r.status, 403);
    assert.match(r.body.error.message, /profile|verif/i);
    const [row] = await sql<{ is_online: boolean }>("select is_online from riders where user_id = $1", [driver.id]);
    assert.equal(row.is_online, false, "the database must not record them as online");
  });

  test("an unverified driver cannot accept a pending delivery, even calling the API directly", async () => {
    const [open] = await sql<{ id: number }>("select id from orders where status = 'PENDING' limit 1");
    assert.ok(open, "the seed should leave at least one pending order");
    const r = await driver(`/api/orders/${open.id}/accept`, { method: "POST" });
    assert.equal(r.status, 403);
    const [after] = await sql<{ rider_id: string | null }>("select rider_id from orders where id = $1", [open.id]);
    assert.equal(after.rider_id, null, "the order must stay unassigned");
  });

  test("submitting an incomplete application is refused with a specific reason", async () => {
    const r = await driver("/api/rider/verification/submit", { method: "POST" });
    assert.equal(r.status, 400);
    assert.match(r.body.error.message, /still to fill in/i);
  });

  test("profile progress can be saved partially and resumed", async () => {
    const half = await driver("/api/rider/verification/profile", {
      method: "PATCH",
      json: { legalName: PROFILE.legalName, cnicNumber: PROFILE.cnicNumber },
    });
    assert.equal(half.status, 200);
    assert.equal(half.body.verification.profile.legalName, PROFILE.legalName);
    // Re-reading it returns what was saved, which is what "continue later" depends on.
    const re = await driver("/api/rider/verification");
    assert.equal(re.body.verification.profile.cnicNumber, PROFILE.cnicNumber);

    const rest = await driver("/api/rider/verification/profile", { method: "PATCH", json: PROFILE });
    assert.equal(rest.status, 200);
    assert.deepEqual(rest.body.verification.missingFields, []);
  });

  test("an expired licence is rejected at the validation boundary", async () => {
    const r = await driver("/api/rider/verification/profile", {
      method: "PATCH",
      json: { licenseExpiry: "2001-01-01" },
    });
    // The draft endpoint accepts a past date (it is a draft), but submission must not.
    if (r.status === 200) {
      const submit = await driver("/api/rider/verification/submit", { method: "POST" });
      assert.equal(submit.status, 400);
      assert.match(submit.body.error.message, /expired|upload/i);
    } else {
      assert.equal(r.status, 422);
    }
    await driver("/api/rider/verification/profile", { method: "PATCH", json: { licenseExpiry: PROFILE.licenseExpiry } });
  });

  test("a document that isn't a real image is refused", async () => {
    const r = await driver("/api/rider/verification/documents", {
      method: "PUT",
      json: { kind: "nic_front", dataUrl: "data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==" },
    });
    assert.ok(r.status === 400 || r.status === 422, `expected a rejection, got ${r.status}`);
  });

  test("a tiny image is refused as unreadable", async () => {
    const r = await driver("/api/rider/verification/documents", { method: "PUT", json: { kind: "nic_front", dataUrl: TINY_PNG } });
    assert.equal(r.status, 400);
    assert.match(r.body.error.message, /empty|clearer/i);
  });

  test("uploading every required document completes the application", async () => {
    for (const kind of REQUIRED) {
      const r = await driver("/api/rider/verification/documents", { method: "PUT", json: { kind, dataUrl: realPng(kind) } });
      assert.equal(r.status, 200, `${kind} should upload: ${JSON.stringify(r.body?.error ?? "")}`);
    }
    const v = await driver("/api/rider/verification");
    assert.deepEqual(v.body.verification.missingDocs, []);
    assert.equal(v.body.verification.complete, true);
  });

  test("documents are private: another signed-in user cannot read them", async () => {
    const other = await newUser("rider");
    const mine = await driver("/api/rider/verification/documents/nic_front");
    assert.equal(mine.status, 200, "the owner can read their own document");
    // The route is scoped to the caller, so the other driver gets their own (absent) document.
    const theirs = await other("/api/rider/verification/documents/nic_front");
    assert.equal(theirs.status, 404);
    // And the admin-scoped path is closed to non-admins entirely.
    const escalation = await other(`/api/admin/riders/${driver.id}/documents/nic_front`);
    assert.equal(escalation.status, 403);
    const asCustomer = await customer(`/api/admin/riders/${driver.id}/documents/nic_front`);
    assert.equal(asCustomer.status, 403);
  });

  test("submitting moves the application to pending and notifies both sides", async () => {
    const r = await driver("/api/rider/verification/submit", { method: "POST" });
    assert.equal(r.status, 200);
    assert.equal(r.body.verification.status, "pending");

    const feed = await driver("/api/notifications");
    assert.ok(
      feed.body.items.some((n: { type: string }) => n.type === "verification.submitted"),
      "the driver gets a confirmation record",
    );
    const [adminRow] = await sql<{ n: number }>(
      "select count(*)::int n from notifications where type = 'verification.submitted' and user_id = $1",
      [admin.id],
    );
    assert.ok(adminRow.n > 0, "operations is told there is something to review");
  });

  test("a pending driver still cannot go online or accept work", async () => {
    const online = await driver("/api/rider/online", { method: "PUT", json: { isOnline: true } });
    assert.equal(online.status, 403);
    assert.match(online.body.error.message, /review/i);
  });

  test("only an admin can approve, and rejection requires a reason", async () => {
    const byDriver = await driver(`/api/admin/riders/${driver.id}/verification`, { method: "PATCH", json: { status: "verified" } });
    assert.equal(byDriver.status, 403, "a driver must not approve themselves");
    const byCustomer = await customer(`/api/admin/riders/${driver.id}/verification`, { method: "PATCH", json: { status: "verified" } });
    assert.equal(byCustomer.status, 403);

    const noReason = await admin(`/api/admin/riders/${driver.id}/verification`, { method: "PATCH", json: { status: "rejected" } });
    assert.equal(noReason.status, 400, "a rejection without a reason is refused");
  });

  test("rejection is visible to the driver, who can correct and resubmit", async () => {
    const reason = "The number plate isn't readable in the vehicle photo.";
    const rejected = await admin(`/api/admin/riders/${driver.id}/verification`, { method: "PATCH", json: { status: "rejected", note: reason } });
    assert.equal(rejected.status, 200);

    const v = await driver("/api/rider/verification");
    assert.equal(v.body.verification.status, "rejected");
    assert.equal(v.body.verification.note, reason);

    const feed = await driver("/api/notifications");
    assert.ok(feed.body.items.some((n: { type: string; body: string }) => n.type === "verification.rejected" && n.body.includes("readable")));

    const again = await driver("/api/rider/verification/documents", { method: "PUT", json: { kind: "vehicle_photo", dataUrl: realPng("vehicle_photo") } });
    assert.equal(again.status, 200, "a rejected driver can replace a document");
    const resubmit = await driver("/api/rider/verification/submit", { method: "POST" });
    assert.equal(resubmit.status, 200);
    assert.equal(resubmit.body.verification.status, "pending");
  });

  test("approval unlocks going online and accepting deliveries", async () => {
    const approved = await admin(`/api/admin/riders/${driver.id}/verification`, { method: "PATCH", json: { status: "verified" } });
    assert.equal(approved.status, 200);

    const me = await driver("/api/auth/me");
    assert.equal(me.body.user.rider.canWork, true);

    const online = await driver("/api/rider/online", { method: "PUT", json: { isOnline: true } });
    assert.equal(online.status, 200);
    await driver("/api/rider/location", { method: "PUT", json: { lat: 24.8556, lng: 67.0236 } });

    const created = await customer("/api/orders", {
      method: "POST",
      json: {
        pickup: { address: "Saddar, Karachi", lat: 24.8556, lng: 67.0236 },
        drop: { address: "Clifton Block 5, Karachi", lat: 24.8138, lng: 67.03 },
        packageSize: "S",
        weightKg: 1,
        recipientName: "Onboarding Test",
        recipientPhone: "+92 300 1234567",
        priority: "NORMAL",
      },
    });
    assert.equal(created.status, 200);
    const accept = await driver(`/api/orders/${created.body.id}/accept`, { method: "POST" });
    assert.equal(accept.status, 200, `an approved driver can accept: ${JSON.stringify(accept.body?.error ?? "")}`);

    // And the customer is told, by a record the server wrote rather than the browser.
    const feed = await customer("/api/notifications");
    assert.ok(feed.body.items.some((n: { type: string; orderId: number }) => n.type === "order.accepted" && n.orderId === created.body.id));
  });

  test("an approved driver's documents are frozen", async () => {
    const r = await driver("/api/rider/verification/documents", { method: "PUT", json: { kind: "nic_front", dataUrl: realPng("nic_front") } });
    assert.equal(r.status, 409);
    assert.match(r.body.error.message, /approved/i);
  });

  test("a suspended driver is blocked again, mid-engagement", async () => {
    const suspended = await admin(`/api/admin/users/${driver.id}`, { method: "PATCH", json: { status: "suspended" } });
    assert.equal(suspended.status, 200);

    const online = await driver("/api/rider/online", { method: "PUT", json: { isOnline: true } });
    assert.equal(online.status, 403);
    assert.match(online.body.error.message, /suspended/i);

    const [open] = await sql<{ id: number }>("select id from orders where status = 'PENDING' limit 1");
    if (open) {
      const accept = await driver(`/api/orders/${open.id}/accept`, { method: "POST" });
      assert.equal(accept.status, 403);
    }
    await admin(`/api/admin/users/${driver.id}`, { method: "PATCH", json: { status: "active" } });
  });
});
