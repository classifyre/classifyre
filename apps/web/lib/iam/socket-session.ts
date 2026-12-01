import type { RefreshOutcome } from "./refresh-coordinator";

/**
 * Coordinates Socket.IO connections with BFF session refreshes.
 *
 * When `cf_session` expires after 5 minutes, a Socket.IO upgrade sent before
 * `POST /auth/refresh/` finishes carries the expired cookie and its
 * `subscribe:*` ack fails (`{ success: false }`). Subscribing hooks attach
 * here so they:
 * 1. trigger the shared coordinated refresh once on a rejected subscribe ack;
 * 2. disconnect and reconnect with the fresh `cf_session` cookie whenever this
 *    tab or another tab finishes a refresh.
 */

export interface RefreshableSocket {
  connected: boolean;
  disconnect(): unknown;
  connect(): unknown;
  on(event: string, listener: (...args: unknown[]) => void): unknown;
  off?(event: string, listener: (...args: unknown[]) => void): unknown;
}

type Refresher = () => Promise<RefreshOutcome>;

const listeners = new Set<() => void>();
let activeRefresher: Refresher | null = null;

export function onSessionRefreshed(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function notifySessionRefreshed(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function setSocketSessionRefresher(refresher: Refresher | null): void {
  activeRefresher = refresher;
}

export function attachSocketSessionRefresh(socket: RefreshableSocket): {
  handleSubscribeAck: (ack: unknown) => Promise<void>;
  cleanup: () => void;
} {
  let retriedForCurrentConnection = false;

  const onConnect = () => {
    retriedForCurrentConnection = false;
  };
  socket.on("connect", onConnect);

  const unsubscribe = onSessionRefreshed(() => {
    socket.disconnect();
    socket.connect();
  });

  const handleSubscribeAck = async (ack: unknown): Promise<void> => {
    if (
      !ack ||
      typeof ack !== "object" ||
      !("success" in ack) ||
      (ack as { success?: unknown }).success !== false
    ) {
      return;
    }
    if (retriedForCurrentConnection || !activeRefresher) return;
    retriedForCurrentConnection = true;
    await activeRefresher();
  };

  return {
    handleSubscribeAck,
    cleanup: () => {
      unsubscribe();
      socket.off?.("connect", onConnect);
    },
  };
}
