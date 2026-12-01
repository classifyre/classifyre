import {
  attachSocketSessionRefresh,
  notifySessionRefreshed,
  setSocketSessionRefresher,
} from "./socket-session";

interface FakeSocket {
  connected: boolean;
  disconnect: jest.Mock;
  connect: jest.Mock;
  listeners: Record<string, Array<() => void>>;
  on(event: string, fn: () => void): void;
  off(event: string, fn: () => void): void;
  trigger(event: string): void;
}

function makeSocket(): FakeSocket {
  const listeners: Record<string, Array<() => void>> = {};
  return {
    connected: true,
    disconnect: jest.fn(),
    connect: jest.fn(),
    listeners,
    on(event, fn) {
      (listeners[event] ??= []).push(fn);
    },
    off(event, fn) {
      listeners[event] = (listeners[event] ?? []).filter((l) => l !== fn);
    },
    trigger(event) {
      for (const fn of listeners[event] ?? []) fn();
    },
  };
}

describe("socket session refresh recovery", () => {
  afterEach(() => {
    setSocketSessionRefresher(null);
  });

  it("disconnects and reconnects active sockets when the session is refreshed", () => {
    const socket = makeSocket();
    const { cleanup } = attachSocketSessionRefresh(socket);

    notifySessionRefreshed();

    expect(socket.disconnect).toHaveBeenCalledTimes(1);
    expect(socket.connect).toHaveBeenCalledTimes(1);

    cleanup();
    notifySessionRefreshed();
    expect(socket.connect).toHaveBeenCalledTimes(1);
  });

  it("triggers coordinated refresh when a subscribe ack fails and prevents infinite loops", async () => {
    const socket = makeSocket();
    const refresh = jest.fn().mockResolvedValue("refreshed");
    setSocketSessionRefresher(refresh);

    const { handleSubscribeAck, cleanup } = attachSocketSessionRefresh(socket);

    // First rejection triggers refresh.
    await handleSubscribeAck({ success: false, message: "Unknown namespace" });
    expect(refresh).toHaveBeenCalledTimes(1);

    // A second rejection before reconnect must not loop.
    await handleSubscribeAck({ success: false, message: "Unknown namespace" });
    expect(refresh).toHaveBeenCalledTimes(1);

    // After a fresh connect event, another rejection is allowed to refresh once.
    socket.trigger("connect");
    await handleSubscribeAck({ success: false, message: "Unknown namespace" });
    expect(refresh).toHaveBeenCalledTimes(2);

    // Successful ack does nothing.
    await handleSubscribeAck({ success: true });
    expect(refresh).toHaveBeenCalledTimes(2);

    cleanup();
  });
});
