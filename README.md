# LogiPulse

Courier and last-mile delivery platform built for **SENTEC · The Engineer's Code 2026 · The Web Forces**, where it won 1st prize.

**Live site:** https://nedhackathon.vercel.app/

<p align="center">
  <img src="docs/screenshots/operations.webp" alt="Operations dashboard with live city map" width="270">
  <img src="docs/screenshots/rider.webp" alt="Rider view of nearby requests" width="270">
  <img src="docs/screenshots/home.webp" alt="Landing page" width="270">
</p>

Three connected dashboards — **Customer**, **Rider**, **Operations** — share one PostgreSQL database and one live event stream, so an action in any dashboard appears in the others within about a second.

Day 1 (core courier workflow), Day 2 (Peak Hours priority system) and the extensions (driver verification, live tracking, navigation, push notifications) are complete.

---

## Project overview

A customer books a parcel pickup. The request lands in the shared pool. Every nearby, **approved** rider sees it ranked by a transparent score, and the first to accept wins it atomically. From that moment the customer watches the rider move on a live map, chats with them, and confirms the handover with a 4-digit code. Operations sees the whole city at once and can intervene.

What makes it more than a CRUD app:

| Capability | What it does |
|---|---|
| **Smart Nearby Pickup** | Index-backed geo prefilter, exact Haversine in SQL, then an explainable ranking |
| **Peak Hours priority** | NORMAL / HIGH / URGENT with surge pricing and automatic escalation when requests wait too long |
| **Driver verification** | Full profile + identity/licence/vehicle documents, reviewed by operations before a driver may work |
| **Live tracking** | Real road routes, a moving rider marker, ETA, and a public link the recipient can open with no account |
| **Navigation** | A dedicated driver screen that routes to pickup, then to the drop-off, with a hand-off to Google Maps for voice guidance |
| **Notifications** | Backend-triggered records, delivered as web push (FCM) and email, with an in-app feed that works even when push is denied |
| **Proof of delivery** | A code only the customer and recipient hold; riders never receive it from the API |

---

## Demo accounts

Password for every account: `demo1234`.

| Role | Email | Notes |
|---|---|---|
| Customer | `customer@logipulse.pk` | Sana Mirza — active and past deliveries, some unrated |
| Rider | `rider@logipulse.pk` | Kamran Ali — approved, near Saddar |
| Rider | `rider2@logipulse.pk` | Shahzaib Khan — approved, near Tariq Road (use for the "two riders race" demo) |
| Rider | `nadeem@logipulse.pk` | **Awaiting approval** — documents submitted, blocked from working |
| Rider | `shoaib.rider@logipulse.pk` | **Rejected** — sees the reason, can correct and resubmit |
| Rider | `danish.rider@logipulse.pk` | **Profile incomplete** — has not submitted anything yet |
| Operations | `admin@logipulse.pk` | Ayesha Rahman |

---

## How to run

Requirements: Node 20+ and a PostgreSQL database (Neon works out of the box).

```bash
npm install
cp .env.example .env            # fill in the values (see Environment below)
npm run db:setup                # migrations, then Karachi demo data
npm run dev                     # http://localhost:3000
```

For the demo itself use the production build — it is much faster than dev mode:

```bash
npm run build && npm start
```

Re-seed right before presenting (`npm run db:seed`). Waiting orders escalate with time by design, so a fresh seed gives a realistic NORMAL / HIGH / URGENT mix. Seeding also uploads placeholder driver documents to Cloudinary, so the operations review screen has real images to open.

On a public demo that stays up, set `DEMO_MODE=1`. Open orders with no activity for an hour are then moved back to a few minutes ago (at their booked priority) the next time a page with live figures loads, instead of showing weeks of waiting. Finished orders older than a week move forward by whole weeks, so the 24-hour figures and charts keep showing activity. It rewrites order times, so leave it unset anywhere real orders live.

### Environment

| Variable | Purpose | Required |
|---|---|---|
| `DATABASE_URL` | Postgres connection string (Neon pooled URL) | yes |
| `SESSION_SECRET` | 32+ random bytes signing session cookies (`openssl rand -hex 32`) | yes |
| `GOOGLE_PLACES_API_KEY` | Server-side: Places Autocomplete, Place Details, Geocoding, Directions. Never sent to the browser | for address search and routes |
| `NEXT_PUBLIC_GOOGLE_MAPS_KEY` | Browser key for Maps JavaScript API. Restrict by HTTP referrer | for maps |
| `CLOUDINARY_CLOUD_NAME` / `_API_KEY` / `_API_SECRET` / `_FOLDER` | Private storage for driver identity documents | for driver verification |
| `NEXT_PUBLIC_FIREBASE_*` | Firebase web config + `NEXT_PUBLIC_FIREBASE_VAPID_KEY` (Web Push certificate) | for push |
| `FIREBASE_SERVICE_ACCOUNT_FILE` or `FIREBASE_SERVICE_ACCOUNT_JSON` | Service account used to send via FCM HTTP v1 | for push |
| `SMTP_HOST` / `_PORT` / `_USER` / `_PASS` / `MAIL_FROM` | Transactional email for approval and rejection | optional |

Everything degrades cleanly: without Cloudinary, document upload is disabled and says so; without Firebase, the in-app notification feed still works; without SMTP, emails are skipped and logged. `.env*` and `secrets/` are git-ignored.

### Tests

| Command | Covers | Needs |
|---|---|---|
| `npm test` | Domain rules, pricing, geo, validation, sessions, rate limits, WCAG contrast of every token | nothing |
| `npm run test:integration` | Every API route over HTTP: auth, role matrix, booking, state machine, races, **driver onboarding and approval gates**, chat, tracking, notifications | running server + DB |
| `npm run test:ui` | Real browsers: theme, visual audit, end-to-end journeys, **web push** | running server + DB |
| `npm run e2e` | 27-check lifecycle smoke test | running server |
| `npm run test:perf` | Latency under concurrency | running server + DB |

Server-backed suites create users and orders — **run them against a disposable database, not the demo one.** Browsers install with `npx playwright install chromium webkit`.

---

## Three-dashboard architecture

```
Browser (React 19)
  TanStack Query cache  <──── SSE /api/stream  (live events, resumes from Last-Event-ID)
  fetch /api/*                      ▲
        │                           │
Next.js route handlers (stateless)  │
  handler(): rate limit → session → role check → zod → domain service
        │                           │
  services: orders · verification · notifications · chat · stats · users · google · cloudinary
        │                           │
PostgreSQL: users · riders · rider_documents · orders · messages · ratings
            order_events · notifications · device_tokens · idempotency_keys
```

**One database, three views.** All dashboards read the same `orders` table through role-scoped queries. A customer sees only their own orders; a rider sees the open pool plus their own jobs; operations sees everything. Access is decided per row **on the server**, never by hiding UI.

**Every write is an event.** Each change appends to `order_events`. That one table drives the live stream, order timelines and the operations activity feed.

**Live updates that scale.** Each server instance runs a *single* poller over `order_events` and fans each event out to all of its open SSE connections, filtered by who may see it. 10,000 open dashboards cost one indexed query per second per instance, not 10,000. Browsers reconnect with `Last-Event-ID`, so nothing is lost; queries also poll slowly in the background as a safety net.

**Stateless app tier.** Sessions are signed cookies, so any number of instances sit behind a load balancer.

### Order state machine

`PENDING → ACCEPTED → PICKED_UP → IN_TRANSIT → DELIVERED`, with `CANCELLED` allowed before pickup.

Every transition is a conditional `UPDATE` that names the status it expects, so double taps, stale tabs and races can never skip or repeat a step. A rider can also *release* an accepted job before pickup, which returns it to the pool.

---

## Smart Nearby Pickup (Day 1)

1. The rider's position comes from live GPS, a chosen service area, or a simulated drive along a real road route.
2. The server prefilters pending orders with a **bounding box on a partial index** (`WHERE status = 'PENDING'`), so it only scans open requests near the rider.
3. It then computes **exact Haversine distance in SQL** on that small set and applies the circle filter.
4. Results are ranked by **Smart score**, **Nearest** or **Priority**, inside an adjustable radius.
5. For the chosen job, Google Directions supplies the real road route and ETA.

**Smart score** = `45% closeness + 40% priority + 15% waiting time`, where closeness decays smoothly (`e^(−km/4)`). It is shown to the rider as a breakdown on hover, so the ranking is explainable rather than magic.

---

## Day 2: Peak Hours priority system

- `priority` (`NORMAL` / `HIGH` / `URGENT`) is **one column on the existing `orders` table**, added by its own migration. No new table, no new dashboard.
- Customers pick priority at booking and see the fare for each.
- Riders get priority badges, highlighted rows, a priority filter, and card or decision-table views.
- Operations gets live priority counters, a status-by-priority matrix, a pickup-SLA radar and the ability to re-prioritise any open order — every rider's board re-ranks within a second.
- **Auto-escalation:** a NORMAL request waiting 12 minutes becomes HIGH; a HIGH request waiting 20 minutes becomes URGENT.
- **Surge pricing:** fares rise when waiting requests outnumber free riders, and customers see it before they book.

---

## Day 2: driver verification, tracking, navigation, notifications

### Driver registration and approval

A new rider is sent straight to **Create your driver profile**: full legal name, phone, CNIC number, licence number and expiry, vehicle make/model/colour/year and number plate, plus photographs — profile photo, CNIC front and back, licence front and back, vehicle with number plate, and optionally the registration book and a selfie.

- Progress **autosaves** as they type, so a long form survives a dropped connection.
- Images are downscaled in the browser, then stored in **Cloudinary as private (`authenticated`) assets**. An unsigned Cloudinary URL returns 401; the app never hands one to the browser. Documents are streamed through authorized routes (`/api/rider/verification/documents/<kind>` for the owner, `/api/admin/riders/<id>/documents/<kind>` for operations).
- Operations reviews the application side by side with the submitted details, then approves or rejects. **A rejection must carry a reason**, which is exactly what the driver sees, along with the ability to correct and resubmit.
- The gate is enforced **in the API layer, not the UI**: an unapproved, pending, rejected or suspended driver — or one whose licence has expired — cannot go online and cannot accept a delivery, even calling the API directly with a valid session.

### Live tracking for customers

Once a delivery is assigned, the customer sees the rider's marker move along the real route, with pickup and drop-off pins, status and ETA. The rider's position is pushed (throttled to 2.5 s / 15 m) and reaches the customer over the same SSE stream. Freshness is stated honestly: a position older than 90 s is labelled "last known", not "live". Sharing stops when the delivery is delivered or cancelled. Customers can only open tracking for their own deliveries; the public link carries a server-signed HMAC so sequential order codes cannot be walked.

### Driver navigation

A dedicated screen (`/rider/jobs/<id>/navigate`) routes to the pickup first and switches to the drop-off by itself once the parcel is collected. It shows the road route, remaining distance, ETA and arrival clock, an "I've arrived" action that notifies the customer, and a one-tap hand-off to Google Maps with the destination prefilled for voice guidance. When Directions is unavailable it shows the direct line **dashed and labelled as a straight-line distance** rather than passing it off as a route.

### Notifications

Every notification is **recorded first and delivered second**. The in-app bell reads the record, so someone who denied push still sees what happened; push is a delivery channel, not the record.

- **Web push** via Firebase Cloud Messaging HTTP v1, called directly with a service-account JWT signed by `jose` (no heavyweight admin SDK). Messages are data-only, so the service worker controls how each notification looks and where a click lands — it focuses an existing tab rather than opening new ones.
- Tokens are registered per device, refreshed, and retired when FCM reports them gone; transient failures only count toward a threshold.
- **Email** (approval / rejection) through SMTP, optional and non-blocking.
- Triggered **by the backend** on: application submitted, approved, rejected, new request to available drivers, accepted, arrived, picked up, delivered, cancelled, new chat message, rating received.

---

## Edge cases handled

- **Two riders accept the same order** — one atomic `UPDATE … WHERE status='PENDING' AND rider_id IS NULL RETURNING *`. Postgres picks the winner; the loser gets 409 and a clear message, and the card leaves their board.
- **Double-tap booking** — the form sends an `Idempotency-Key`; a repeat returns the original order.
- **Fake deliveries** — delivery needs the recipient's 4-digit code; riders never receive it from the API, and guessing is cut off after 5 tries per order per minute.
- **Unapproved / rejected / suspended driver, expired licence** — blocked at the API, verified by tests that call it directly.
- **Rider limits** — at most 3 active jobs, must be online, approved and not suspended.
- **Rider can't make it** — release before pickup returns the job to the pool and tells the customer.
- **Document privacy** — one driver cannot read another's documents; non-admins cannot reach the operations document route at all.
- **Maps outage** — Google failures become a 503 with a human message, never an unhandled 500; the UI falls back to straight-line distance, labelled as such.
- **GPS denied or lost** — the rider picks a service area instead; the customer sees "last known position".
- **Duplicate toasts** — the live stream and foreground push share a toast id, so one event shows one message.
- **Abuse** — per-IP rate limits everywhere, stricter on login, booking, uploads and the simulator.

---

## Tech stack

- **Next.js 16** (App Router, Turbopack, PPR, `proxy.ts` role guard) · **React 19**
- **PostgreSQL** + **Drizzle ORM** with versioned SQL migrations
- **TanStack Query**, invalidated by a **Server-Sent Events** stream
- **Tailwind CSS v4** tokens (light + dark), **Motion**, **Radix**, **cmdk**, **Phosphor**, **Geist**
- **Google Maps JS / Places / Directions** — proxied and cached server-side
- **Cloudinary** (private authenticated assets) · **Firebase Cloud Messaging** (HTTP v1) · **Nodemailer**
- **zod** on every input · **jose** signed HttpOnly cookies · **bcrypt** password hashing

---

## Verification status

Run on this machine against the live services, not assumed from code:

| Area | Result |
|---|---|
| `npm test` (unit) | **123 pass** |
| Driver onboarding + authorization integration suite | **17 pass** (new suite) |
| Orders / auth / admin-access integration suites | **pass** |
| `npm run e2e` | **27 checks pass** |
| Typecheck, lint, production build | **clean** |
| Cloudinary | **verified live** — upload succeeded, unsigned URL returns 401, signed URL returns 200; 89 documents seeded |
| FCM credentials + HTTP v1 | **verified live** — OAuth succeeded, FCM accepted the request and rejected only a deliberately fake token |
| Web push, real browser | **verified** — Chromium (persistent profile) obtained an FCM token, the server addressed it and FCM accepted the message (`sent_1/1`); dead tokens auto-retired |
| SMTP | **verified live** — real message accepted by Gmail with a message id |
| Service worker | registers and activates; also activates with a broken config so notification clicks keep working |

**Known limits, stated plainly:**

- Push token issuance in **automated** Chromium is timing-sensitive on a cold profile (Chrome disables the Push API in incognito, so the test uses a persistent profile). It succeeded in repeat runs; the test reports the blocker instead of passing silently when it does not.
- **Background** notification display (app closed) was not asserted automatically — it needs a hosted HTTPS origin and a real device. The send path to FCM is verified; the display step is the browser's.
- iOS Safari only supports web push for home-screen installed PWAs — expected platform behaviour.
- `drizzle-kit generate` may prompt interactively if the schema is changed again; migrations themselves apply non-interactively.

---

## Judges' questions

**Architecture — how does data created on the User Dashboard become available on the Rider Dashboard?**
The customer's booking is one `POST /api/orders` that validates with zod, prices the trip, and inserts the order **and** an `order.created` row in `order_events` inside a single transaction. Riders don't poll that table directly: each server instance runs one poller over `order_events` and fans new rows out over SSE to every connected dashboard, filtered by who is allowed to see them. The rider's browser receives the event, invalidates exactly the affected TanStack Query keys, and re-fetches the nearby feed — ranked for *that* rider's position. There is no second database and no sync job: one table, three role-scoped views of it.

**Concurrency — what happens if two riders accept the same order?**
Exactly one wins, decided by Postgres. Accept is a single conditional update: `UPDATE orders SET rider_id = $1, status='ACCEPTED' WHERE id = $2 AND status='PENDING' AND rider_id IS NULL RETURNING *`. The second rider's statement matches zero rows, gets HTTP 409 with "Too late — *name* already accepted this order", and the card disappears from their board. There is no read-then-write window to lose. A per-rider advisory lock additionally serialises one rider's own concurrent taps, so a burst can't push them past the 3-job cap. This is covered by a test that fires both accepts in parallel and asserts the 200/409 split.

**Location — how are you calculating the nearest pickup?**
Two stages, because the exact maths is too expensive to run over every row. First, a bounding box around the rider hits a **partial index on `(pickup_lat, pickup_lng) WHERE status='PENDING'`**, so only open requests in the neighbourhood are scanned. Second, exact **Haversine distance is computed in SQL** on that small set and the circle filter applied — real computed distance, never a stored label. Ranking then blends distance with priority and waiting time. For the job the rider picks, Google Directions gives the actual road route and ETA.

**State — how do changes in order status propagate between dashboards?**
Every transition appends to `order_events` in the same transaction as the status change, so the log can never disagree with the order. The SSE bus pushes that event to the customer, the rider and operations at once; each client invalidates the precise query keys involved and re-renders from fresh server data in about a second. Transitions themselves are guarded: each update names the status it expects, so a stale tab or double tap cannot skip or repeat a step. If the stream drops, the browser reconnects with `Last-Event-ID` and loses nothing, and background polling is the safety net.

**Day 2 — how did you modify your architecture to support priority orders?**
Minimally, on purpose. Priority is **one enum column on the existing `orders` table** plus one index on `(status, priority)` — one migration, no new table, no new dashboard, no change to the state machine. Everything else is a consequence: the fare formula multiplies by priority, the dispatch score weights it at 40%, the escalation job promotes requests that have waited too long, and the three dashboards each read the same column. That's the benefit of having kept pricing, scoring and the state machine in one shared domain module that both the server and the client import — the rule changed in one file and could not drift between them.

**Engineering — with 10,000 riders, what would you change?**
What already holds: stateless instances behind a load balancer, signed-cookie sessions, a pooled database, **one** event poller per instance rather than one per connection, index-backed geo prefiltering, cached Google calls, and bounded payloads. What I would change, in order: replace the poller with Postgres `LISTEN/NOTIFY` or Redis pub/sub so events are pushed rather than polled; move geo search to PostGIS `geography` with a GiST index (or H3 cells) so the prefilter stays sub-millisecond; add read replicas for the dashboards and analytics; move escalation and notification fan-out into a proper job queue with retries; and shard the SSE tier behind a dedicated gateway so app instances stay short-lived. Rider location writes would go to Redis first and be flushed to Postgres periodically — at 10,000 riders that is the hottest write path by far.

---

## Project layout

```
src/
  app/            routes: (auth), customer, rider, admin, track, api/*
  components/     ui primitives, app shell, map, orders, customer, rider, admin, track
  db/             schema and pooled client
  lib/            domain rules (state machine, pricing, scoring, SLA, onboarding), geo, validation, client hooks, push
  server/         orders · verification · notifications · push · email · cloudinary · chat · stats · users · events · google
public/           firebase-messaging-sw.js (background notifications)
drizzle/          SQL migrations (0000 Day 1 · 0001 Day 2 priority · 0002–0004 verification, ratings, profiles, push)
scripts/          migrate, seed, e2e, placeholder document images
tests/            unit · integration (incl. driver onboarding) · ui (incl. push) · perf
docs/STRATEGY.md  judging plan, demo script, Q&A notes
```
