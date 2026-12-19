import { api } from "@workspace/api-client";
import {
  createChatSaver,
  loadKeptThreads,
  toSavedChat,
  type KeptThread,
} from "./assistant-chats";

jest.mock("@workspace/api-client", () => ({
  api: {
    assistantChats: {
      assistantChatsControllerList: jest.fn(),
      assistantChatsControllerSave: jest.fn(),
    },
  },
}));

const list = api.assistantChats
  .assistantChatsControllerList as jest.MockedFunction<
  typeof api.assistantChats.assistantChatsControllerList
>;
const save = api.assistantChats
  .assistantChatsControllerSave as jest.MockedFunction<
  typeof api.assistantChats.assistantChatsControllerSave
>;

const greeting = { id: "hi", role: "assistant", content: "Hi", isIntro: true };

function thread(id: string, overrides: Partial<KeptThread> = {}): KeptThread {
  return {
    id,
    title: id,
    messages: [{ id: `${id}-1`, role: "user", content: "Revenue by region" }],
    pendingConfirmation: null,
    ...overrides,
  } as KeptThread;
}

/** Let the saver's queue run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  list.mockReset();
  save.mockReset();
  save.mockResolvedValue({} as never);
});

describe("toSavedChat", () => {
  it("keeps nothing of a conversation nobody has written in", () => {
    expect(
      toSavedChat("data-product", thread("a", { messages: [] })),
    ).toBeNull();
    expect(
      toSavedChat(
        "data-product",
        thread("a", { messages: [greeting] as KeptThread["messages"] }),
      ),
    ).toBeNull();
  });

  const applied = (before: unknown, id = "m") => ({
    id,
    role: "assistant",
    content: "Here is a query",
    change: {
      actions: [{ type: "set_sql", sql: "SELECT 1" }],
      status: "applied",
      before,
    },
  });

  it("keeps the undo snapshot of a page that names itself", () => {
    const body = toSavedChat(
      "data-product",
      thread("a", {
        messages: [
          applied({ page: "data-product:p1", state: { sql: "SELECT 0" } }),
        ] as KeptThread["messages"],
      }),
    );

    const [message] = body!.messages as Array<{
      change: Record<string, unknown>;
    }>;
    expect(message!.change).toEqual({
      actions: [{ type: "set_sql", sql: "SELECT 1" }],
      status: "applied",
      before: { page: "data-product:p1", state: { sql: "SELECT 0" } },
    });
    expect(body!.scope).toBe("data-product");
  });

  it("leaves behind a snapshot only good for this page session", () => {
    const body = toSavedChat(
      "data-product",
      thread("a", {
        messages: [
          applied({ page: null, state: { sql: "SELECT 0" } }),
        ] as KeptThread["messages"],
      }),
    );
    const [message] = body!.messages as Array<{
      change: Record<string, unknown>;
    }>;
    expect(message!.change).toEqual({
      actions: [{ type: "set_sql", sql: "SELECT 1" }],
      status: "applied",
    });
  });

  it("keeps snapshots of the newest applied changes only", () => {
    const messages = Array.from({ length: 7 }, (_, index) =>
      applied({ page: "data-product:p1", state: index }, `m${index}`),
    );
    const body = toSavedChat(
      "data-product",
      thread("a", { messages: messages as KeptThread["messages"] }),
    );
    const kept = (
      body!.messages as Array<{ change: { before?: { state: number } } }>
    ).map((message) => message.change.before?.state ?? null);
    expect(kept).toEqual([null, null, 2, 3, 4, 5, 6]);
  });
});

describe("loadKeptThreads", () => {
  const chat = (id: string, messages: unknown) => ({
    id,
    scope: "data-product",
    title: id,
    messages,
    pendingConfirmation: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  it("brings a kept undo snapshot back with its page", async () => {
    list.mockResolvedValue([
      chat("a", [
        {
          id: "m",
          role: "assistant",
          content: "Here",
          change: {
            actions: [{ type: "set_sql", sql: "SELECT 1" }],
            status: "applied",
            before: { page: "data-product:p1", state: { typed: "SELECT 0" } },
          },
        },
      ]),
    ] as never);

    const [kept] = await loadKeptThreads("data-product");

    expect(kept!.messages[0]!.change?.before).toEqual({
      page: "data-product:p1",
      state: { typed: "SELECT 0" },
    });
  });

  it("brings the conversations back with no undo snapshot", async () => {
    list.mockResolvedValue([
      chat("a", [
        {
          id: "m",
          role: "assistant",
          content: "Here",
          change: {
            actions: [{ type: "set_sql", sql: "SELECT 1" }],
            status: "pending",
          },
        },
      ]),
    ] as never);

    const [kept] = await loadKeptThreads("data-product");

    expect(list).toHaveBeenCalledWith({ scope: "data-product" });
    expect(kept!.messages[0]!.change).toMatchObject({
      status: "pending",
      before: null,
    });
  });

  it("leaves out a damaged conversation and keeps the rest", async () => {
    list.mockResolvedValue([
      chat("broken", [{ nonsense: true }]),
      chat("fine", [{ id: "m", role: "user", content: "hello" }]),
    ] as never);

    expect((await loadKeptThreads("data-product")).map((t) => t.id)).toEqual([
      "fine",
    ]);
  });

  it("keeps the chat working when the server cannot be reached", async () => {
    list.mockRejectedValue(new Error("offline"));

    expect(await loadKeptThreads("data-product")).toEqual([]);
  });
});

describe("createChatSaver", () => {
  it("sends a conversation once, and again only when it changed", async () => {
    const saver = createChatSaver();
    const a = thread("a");

    saver.save("data-product", [a]);
    saver.save("data-product", [a]);
    await settle();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0]![0].id).toBe("a");

    saver.save("data-product", [
      { ...a, messages: [...a.messages, { ...a.messages[0]!, id: "next" }] },
    ]);
    await settle();
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("does not send what was just loaded, or an empty conversation", async () => {
    const saver = createChatSaver();
    const loaded = thread("loaded");

    saver.markKept("data-product", [loaded]);
    saver.save("data-product", [loaded, thread("empty", { messages: [] })]);
    await settle();

    expect(save).not.toHaveBeenCalled();
  });

  it("sends the changes of one conversation in the order they were made", async () => {
    const order: string[] = [];
    save.mockImplementation(async ({ saveAssistantChatDto }) => {
      await new Promise((resolve) =>
        setTimeout(resolve, order.length === 0 ? 20 : 0),
      );
      order.push(saveAssistantChatDto.title);
      return {} as never;
    });
    const saver = createChatSaver();

    saver.save("data-product", [thread("a", { title: "older" })]);
    saver.save("data-product", [thread("a", { title: "newer" })]);
    await new Promise((resolve) => setTimeout(resolve, 60));

    expect(order).toEqual(["older", "newer"]);
  });

  it("tries again with the next change after a failed send", async () => {
    save.mockRejectedValueOnce(new Error("offline"));
    const saver = createChatSaver();
    const a = thread("a");

    saver.save("data-product", [a]);
    await settle();
    saver.save("data-product", [a]);
    await settle();

    expect(save).toHaveBeenCalledTimes(2);
  });

  it("starts over for another person", async () => {
    const saver = createChatSaver();
    const a = thread("a");
    saver.save("data-product", [a]);
    await settle();

    saver.reset();
    saver.save("data-product", [a]);
    await settle();

    expect(save).toHaveBeenCalledTimes(2);
  });
});
