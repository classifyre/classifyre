"use client";

import { useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { useNamespace } from "@/components/namespace-provider";
import { attachSocketSessionRefresh } from "@/lib/iam/socket-session";
import { getWebSocketUrl } from "@/lib/websocket-url";

const WS_URL = getWebSocketUrl();

/**
 * A worker hands notifications out, and where it runs in a pod of its own the
 * socket of the API does not hear of them: so it also looks again every minute
 * and when somebody comes back to the tab.
 */
const LOOK_AGAIN_MS = 60_000;
/** Coming back to the tab says so twice, as focus and as visibility. */
const JUST_LOOKED_MS = 1_000;

export function useNotificationsWebSocket({
  onChange,
  onCreated,
}: {
  onChange?: () => void;
  /** Fires with the full notification payload when a new one is created. */
  onCreated?: (notification: Record<string, unknown>) => void;
} = {}) {
  const socketRef = useRef<Socket | null>(null);
  const { slug: namespaceSlug } = useNamespace();
  const callbackRef = useRef<(() => void) | undefined>(onChange);
  const createdRef = useRef<typeof onCreated>(onCreated);
  const [isConnected, setIsConnected] = useState(false);

  useEffect(() => {
    callbackRef.current = onChange;
    createdRef.current = onCreated;
  }, [onChange, onCreated]);

  useEffect(() => {
    const socket = io(`${WS_URL}/notifications`, {
      auth: { namespaceSlug },
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionAttempts: 10,
      autoConnect: true,
    });

    socketRef.current = socket;
    const { handleSubscribeAck, cleanup: cleanupSessionRefresh } =
      attachSocketSessionRefresh(socket);

    const handleChange = () => {
      callbackRef.current?.();
    };

    const subscribe = () => {
      socket.emit("subscribe:notifications", (ack: unknown) => {
        void handleSubscribeAck(ack);
      });
    };

    socket.on("connect", () => {
      setIsConnected(true);
      subscribe();
    });

    socket.on("disconnect", () => {
      setIsConnected(false);
    });

    socket.on("connect_error", () => {
      setIsConnected(false);
    });

    socket.on("reconnect", () => {
      setIsConnected(true);
      subscribe();
    });

    socket.on(
      "notification:created",
      (notification: Record<string, unknown>) => {
        createdRef.current?.(notification);
        handleChange();
      },
    );
    socket.on("notification:updated", handleChange);
    socket.on("notification:deleted", handleChange);
    socket.on("notifications:changed", handleChange);

    return () => {
      cleanupSessionRefresh();
      if (socket.connected) {
        socket.emit("unsubscribe:notifications");
      }
      socket.disconnect();
      socketRef.current = null;
    };
  }, [namespaceSlug]);

  useEffect(() => {
    let looked = 0;
    const look = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - looked < JUST_LOOKED_MS) return;
      looked = Date.now();
      callbackRef.current?.();
    };
    const timer = window.setInterval(look, LOOK_AGAIN_MS);
    window.addEventListener("focus", look);
    document.addEventListener("visibilitychange", look);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", look);
      document.removeEventListener("visibilitychange", look);
    };
  }, []);

  return {
    isConnected,
  };
}
