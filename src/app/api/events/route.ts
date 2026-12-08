import { getServerSession } from "@/lib/server/auth";
import { subscribeRealtimeEvents } from "@/lib/server/realtime";

export const dynamic = "force-dynamic";

/**
 * Serverless functions are capped at 300s, so an endless SSE stream always
 * dies as a timeout on Vercel. Close cleanly well before that and let
 * EventSource reconnect; Supabase Realtime and the foreground poll still
 * cover updates in the meantime.
 */
const STREAM_LIFETIME_MS = 50_000;
const HEARTBEAT_MS = 20_000;

export async function GET(request: Request) {
  const session = await getServerSession();
  if (!session) {
    return new Response("Unauthorized", { status: 401 });
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      let closed = false;
      let heartbeat: ReturnType<typeof setInterval> | null = null;
      let lifetime: ReturnType<typeof setTimeout> | null = null;
      let unsubscribe: (() => void) | null = null;

      const close = () => {
        if (closed) return;
        closed = true;
        if (heartbeat) clearInterval(heartbeat);
        if (lifetime) clearTimeout(lifetime);
        unsubscribe?.();
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      };

      const send = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
          );
        } catch {
          close();
        }
      };

      try {
        controller.enqueue(encoder.encode("retry: 5000\n\n"));
      } catch {
        close();
        return;
      }

      send("connected", { ok: true, at: Date.now() });

      unsubscribe = subscribeRealtimeEvents((ev) => {
        send("update", ev);
      });

      heartbeat = setInterval(() => {
        send("ping", { at: Date.now() });
      }, HEARTBEAT_MS);

      lifetime = setTimeout(close, STREAM_LIFETIME_MS);
      request.signal.addEventListener("abort", close);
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
