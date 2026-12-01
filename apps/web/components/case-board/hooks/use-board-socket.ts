"use client";

import * as React from "react";
import { io, type Socket } from "socket.io-client";
import { useNamespace } from "@/components/namespace-provider";
import { attachSocketSessionRefresh } from "@/lib/iam/socket-session";
import { getWebSocketUrl } from "@/lib/websocket-url";
import { useTranslation } from "@/hooks/use-translation";
import { useBoardStore } from "../store/board-context";
import { useChangedToast } from "./use-changed-toast";

export interface CaseRoomChangedEvent {
  caseId: string;
  version: number;
  actor: string | null;
  clientId: string;
  summary: string;
}

interface PresenceMember {
  socketId: string;
  name: string;
}

/**
 * Shared `/case-board` room hook used by both investigation boards and data
 * request workspaces for live change sync and presence-lite.
 */
export function useCaseRoomSocket(
  caseId: string,
  clientId: string,
  handlers: {
    onChanged: (event: CaseRoomChangedEvent) => void;
    onPresence: (others: string[]) => void;
  },
): void {
  const { t } = useTranslation();
  const { slug } = useNamespace();
  const tRef = React.useRef(t);
  tRef.current = t;
  const handlersRef = React.useRef(handlers);
  handlersRef.current = handlers;

  React.useEffect(() => {
    if (!caseId || !slug) return;
    const socket: Socket = io(`${getWebSocketUrl()}/case-board`, {
      auth: { namespaceSlug: slug },
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionAttempts: 20,
    });
    const { handleSubscribeAck, cleanup: cleanupSessionRefresh } =
      attachSocketSessionRefresh(socket);
    const subscribe = () =>
      socket.emit("subscribe", { caseId }, (ack: unknown) => {
        void handleSubscribeAck(ack);
      });

    socket.on("connect", subscribe);
    socket.on("changed", (event: CaseRoomChangedEvent) => {
      if (event.caseId !== caseId || event.clientId === clientId) return;
      handlersRef.current.onChanged(event);
    });
    socket.on("presence", (members: PresenceMember[]) => {
      const others = members
        .filter((m) => m.socketId !== socket.id)
        .map((m) => m.name || tRef.current("caseBoard.someone"));
      handlersRef.current.onPresence(others);
    });
    return () => {
      cleanupSessionRefresh();
      socket.emit("unsubscribe");
      socket.disconnect();
    };
  }, [caseId, clientId, slug]);
}

/**
 * Async collaboration (PRD §5.12, D1): after another tab writes, the API
 * pushes `changed`; this board refetches and merges, keeping its own
 * unflushed ops on top, and says who changed what. Presence-lite lists the
 * other people with the board open. No live cursors — that is Phase 8.
 */
export function useBoardSocket(caseId: string): void {
  const store = useBoardStore();
  const sayWhoChangedIt = useChangedToast(`case-board-changed-${caseId}`);

  useCaseRoomSocket(caseId, store.getState().clientId, {
    onChanged: (event) => {
      store.getState().refetch();
      sayWhoChangedIt(event);
    },
    onPresence: (others) => {
      store.getState().setPresence(others);
    },
  });
}
