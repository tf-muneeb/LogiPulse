# LogiPulse: Winning Strategy & Build Plan

Hackathon: SENTEC · The Engineer's Code 2025 · The Web Forces
Product: courier & last-mile delivery platform with three connected role dashboards (Customer, Rider, Admin).

## 1. What the judges actually score (100 pts) and how we take each point

| Criteria | Pts | How LogiPulse wins it |
|---|---|---|
| UI/UX & Usability | 25 | A mature "operations instrument" design language: one accent, Geist type, tabular mono numbers, role-specific layouts (customer = calm tracker, rider = mobile-first job board, admin = dense command center). Light + dark, fully responsive, skeletons, empty and error states everywhere, keyboard command palette. |
| Complete Courier Workflow | 25 | One PostgreSQL database, one domain service. Every transition goes through a server-side **state machine** (PENDING → ACCEPTED → PICKED_UP → IN_TRANSIT → DELIVERED, plus CANCELLED). Every change writes an `order_events` row which drives the live stream, timelines and the admin feed. |
| Smart Nearby Pickup | 15 | Real geo math: rider GPS (or chosen area) → SQL bounding-box prefilter on an index → exact **Haversine** distance in SQL → sorted nearest first. Real **road distance + ETA** from Google Directions for the selected order. Radius slider, live re-rank when the rider moves. |
| User ↔ Rider Chat | 5 | Per-order chat, only between the customer and the assigned rider (enforced server side), live delivery, quick replies, unread badges, system messages on status change. |
| Day 2 Priority System | 15 | `priority` is a column on the same `orders` table (no new dashboard). Badges + row highlight, filters on rider and admin, rider decision view sorting by Nearest / Priority / **Smart Score** (distance + priority + wait time, explained), admin live NORMAL / HIGH / URGENT counters over the live stream. |
| Code Quality | 10 | TypeScript strict, modular layers (`db` → `services` → `api routes` → `hooks` → `ui`), zod validation on every input, typed API errors, optimistic-lock concurrency, rate limiting, clean commit history. |
| Pitch | 5 | Demo script below, built-in demo accounts (one click per role), Peak Hour Simulator for Day 2. |

## 2. Architecture

```
Browser (React 19, Next.js App Router)
   │  TanStack Query cache  ◄──── SSE /api/stream (live events, cursor resume)
   │  fetch /api/*                      ▲
   ▼                                    │
Next.js Route Handlers (stateless, serverless-ready)
   │  auth (JWT cookie, role guard in proxy/middleware)
   │  zod validation → domain services (orders, dispatch, pricing, chat, geo)
   ▼
PostgreSQL (Neon, pooled)  users · riders · orders · messages · order_events
   ▲
   └─ Google Places / Directions (server-side proxy, key never reaches the browser)
```

Key decisions

- **Shared data, not shared screens.** All three dashboards read the same `orders` table through role-scoped queries. A customer only ever sees their orders; a rider sees PENDING orders plus their own; admin sees everything.
- **Live updates without WebSocket infrastructure.** Every write appends to `order_events` (monotonic id). `/api/stream` is a Server-Sent Events endpoint. Each server instance runs **one** shared poller over that table and fans events out to all of its connected clients, filtered by role. 10,000 open dashboards cost one cheap indexed query per second per instance, not 10,000. Browsers resume from `Last-Event-ID`, and fall back to polling if SSE drops.
- **Concurrency (judge question: two riders accept the same order).** Accept is a single atomic conditional update:
  `UPDATE orders SET rider_id=$1, status='ACCEPTED', version=version+1 WHERE id=$2 AND status='PENDING' AND rider_id IS NULL RETURNING *`.
  Postgres row locking guarantees exactly one winner; the loser gets HTTP 409 and a clear toast ("Already taken by another rider"). Every other transition uses the same "expected status" guard, so double clicks and stale tabs can never corrupt state.
- **Nearest pickup at scale.** Bounding box on `(pickup_lat, pickup_lng)` partial index where `status='PENDING'`, then Haversine on the reduced set. At 10,000+ riders: PostGIS `geography` + GiST index or H3/geohash cells, read replicas, Redis for the event bus.
- **Security.** Passwords hashed with bcrypt, signed HttpOnly session cookie (jose), role guard at the edge and again in every handler, chat and order access checked per row, Google key server-side only, per-IP rate limits, idempotency key on order creation (no double orders from double taps).

## 3. Data model

| Table | Key columns |
|---|---|
| `users` | id, name, email (unique), password_hash, role (customer/rider/admin), phone, status (active/suspended), created_at |
| `riders` | user_id (pk/fk), vehicle (bike/car/van), plate, is_online, lat, lng, location_at, rating, completed_count |
| `orders` | id, code (LP-1042), customer_id, rider_id, status, **priority**, pickup/drop address + lat/lng, package size/weight/notes, recipient name/phone, distance_km, fare, surge, delivery_otp, version, created_at, accepted_at, picked_up_at, in_transit_at, delivered_at, cancelled_at, cancel_reason, escalated_at |
| `messages` | id, order_id, sender_id, body, kind (text/system), created_at, read_at |
| `order_events` | id (bigserial cursor), order_id, type, actor_id, data jsonb, created_at |
| `idempotency_keys` | key, user_id, order_id, created_at |

Indexes: partial index on pending orders by location, `(customer_id, created_at)`, `(rider_id, status)`, `(status, priority)`, `(order_id, id)` on messages, `id` cursor on events.

## 4. Day 1 scope (complete)

1. Login / role selection with one-click demo accounts, signup for customers and riders.
2. Customer: request courier (Google Places autocomplete, live fare quote with distance), my orders, live status timeline, assigned rider card, chat.
3. Rider: online/offline, location from GPS or an area picker, available orders ranked by real distance, radius filter, accept, status updates, chat, active job view.
4. Admin: KPIs, orders table (search, status filter, reassign/cancel), users and riders management (suspend/activate), live activity feed.
5. Shared live workflow across all three via the event stream.

## 5. Day 2 scope (Peak Hours: Priority Delivery System)

1. Priority display: NORMAL / HIGH / URGENT badges, HIGH and URGENT rows highlighted (URGENT with a calm pulse, not a siren).
2. Filtering by priority for rider and admin.
3. Rider decision view: Order · Distance · Priority · Wait · Smart Score, sortable by Nearest / Priority / Smart.
4. Admin analytics: live NORMAL / HIGH / URGENT counts, distribution bar, priority mix by status.
Architecture change story: one enum column + one index + one scoring function. No new dashboard, no new table.

## 6. Out-of-scope features that make judges notice

1. **Dispatch Brain (Smart Score).** Explainable ranking that blends distance, priority and waiting time, with a "why this order" breakdown and a "best pick" recommendation for the rider.
2. **Live tracking with real routes + public tracking link.** Road route and ETA from Google Directions, rider marker moving on the map (real GPS or "simulate drive"), and a shareable `/track/LP-XXXX` page the recipient opens without an account.
3. **Proof of Delivery OTP.** The customer gets a 4-digit code; the rider can only mark Delivered after entering it. Stops fake deliveries.
4. **Peak Hours engine.** Auto-escalation (pending NORMAL orders become HIGH after a wait threshold, HIGH become URGENT), SLA risk radar for admin, and surge pricing from live demand vs online riders shown before booking.
5. **Peak Hour Simulator + Command Palette.** Admin can launch a burst of realistic Karachi orders with a chosen priority mix and watch counters and rider lists react live. Ctrl/⌘K palette to jump to any order, page or action.

## 7. Demo script (3 minutes, follows the standard sequence)

1. Login screen: three demo roles, one click each (open Customer, Rider, Admin in three tabs).
2. Customer books Clifton → Saddar, picks URGENT, sees fare and distance.
3. Rider tab: order appears instantly at the top, distance computed from rider location.
4. Toggle sort Nearest / Smart, change radius, show "why this order".
5. Accept. Customer tab shows the rider card live. (Bonus: second rider tries to accept, gets 409.)
6. Chat both ways.
7. Picked Up → In Transit (rider moves on map) → Delivered with OTP. Customer + Admin update live.
8. Admin: KPIs, live feed, orders table.
9. Day 2: run Peak Simulator, show priority counters, filters, escalation.

## 8. Judge Q&A cheat sheet

- **Data flow:** one Postgres DB; customer POST creates the row + event; rider list queries PENDING orders; SSE pushes the event to every connected dashboard.
- **Two riders accept:** atomic conditional UPDATE, exactly one row returned, the other gets 409.
- **Nearest pickup:** rider coordinates → bounding box on an index → Haversine in SQL → sorted; road ETA via Directions for the chosen order.
- **Status propagation:** state machine in one service; each transition writes `order_events`; SSE fan-out; clients invalidate their cache.
- **Day 2 change:** added `priority` enum column + index, a scoring function, UI filters. Nothing rebuilt.
- **10,000 riders:** PostGIS/H3 cells, Redis pub/sub or Postgres LISTEN/NOTIFY for the bus, read replicas, horizontal stateless app instances, queue for escalation jobs.
