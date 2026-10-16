import type { NextRequest } from "next/server";
import { bus, canSee, readEventsSince, latestEventId, type LiveEvent } from "@/server/events";
import { getSession } from "@/server/http";

// Serverless platforms cap request duration; EventSource reconnects with Last-Event-ID and resumes losslessly.
export const maxDuration = 300;

/**
 * Server-Sent Events: one long-lived HTTP response per open dashboard.
 * Events come from the shared in-process bus (one DB poll per instance),
 * are filtered by what this user is allowed to see, then streamed.
 */
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return new Response("Unauthorized", { status: 401 });

  const resumeFrom = Number(req.headers.get("last-event-id") ?? req.nextUrl.searchParams.get("since") ?? 0);
  let lastId = Number.isSafeInteger(resumeFrom) && resumeFrom > 0 ? resumeFrom : 0;
  const encoder = new TextEncoder();

  let cleanup = () => {};
  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      const send = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          closed = true;
        }
      };
      // Highest event id already sent on this connection. Replay and the live bus can overlap,
      // so everything goes through this cursor: no duplicates, and nothing older than the client has.
      let cursor = lastId;
      const deliver = (events: LiveEvent[]) => {
        for (const e of events) {
          if (e.id <= cursor) continue;
          cursor = e.id;
          if (canSee(session, e)) send(`id: ${e.id}\nevent: change\ndata: ${JSON.stringify(e)}\n\n`);
        }
      };

      // Subscribe before reading the backlog so nothing that happens in between is lost;
      // live events are held back until the backlog has been sent, to keep ids in order.
      let buffered: LiveEvent[] | null = [];
      const unsubscribe = bus.subscribe((events, reset) => {
        if (reset) {
          // Ids started over (database re-seeded): accept the new ids and have the client refetch everything.
          cursor = 0;
          send(`event: sync\ndata: {}\n\n`);
          return;
        }
        if (buffered) buffered.push(...events);
        else deliver(events);
      });
      const heartbeat = setInterval(() => send(`: ping ${Date.now()}\n\n`), 15_000);
      cleanup = () => {
        closed = true;
        clearInterval(heartbeat);
        unsubscribe();
        try {
          controller.close();
        } catch {}
      };
      req.signal.addEventListener("abort", () => cleanup());
      if (req.signal.aborted) return cleanup(); // client left before we were set up

      send(`retry: 2000\n\n`);
      // A resume point beyond the newest event means the ids were reset since; start fresh.
      if (lastId > 0 && lastId > (await latestEventId().catch(() => lastId))) cursor = lastId = 0;
      if (lastId > 0) {
        // Replay anything missed while reconnecting, then go live.
        deliver(await readEventsSince(lastId, 500).catch(() => []));
      } else {
        cursor = await latestEventId().catch(() => 0);
        send(`id: ${cursor}\nevent: ready\ndata: {}\n\n`);
      }
      const pending = buffered;
      buffered = null;
      deliver(pending.sort((a, b) => a.id - b.id));
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
