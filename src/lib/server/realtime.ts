import { EventEmitter } from "node:events";

export interface RealtimeBusEvent {
  type: "state_updated" | "alert" | "sync";
  revision: number;
  summary?: string;
  at: number;
}

const globalForRealtime = globalThis as unknown as {
  __nlRealtimeBus?: EventEmitter;
  __nlRealtimeRevision?: number;
};

const bus =
  globalForRealtime.__nlRealtimeBus ||
  (() => {
    const emitter = new EventEmitter();
    emitter.setMaxListeners(200);
    globalForRealtime.__nlRealtimeBus = emitter;
    return emitter;
  })();

export function emitRealtimeEvent(
  type: RealtimeBusEvent["type"],
  summary?: string,
): RealtimeBusEvent {
  const rev = (globalForRealtime.__nlRealtimeRevision || 0) + 1;
  globalForRealtime.__nlRealtimeRevision = rev;
  const event: RealtimeBusEvent = {
    type,
    revision: rev,
    summary,
    at: Date.now(),
  };
  bus.emit("update", event);
  return event;
}

export function subscribeRealtimeEvents(
  listener: (event: RealtimeBusEvent) => void,
): () => void {
  bus.on("update", listener);
  return () => {
    bus.off("update", listener);
  };
}
