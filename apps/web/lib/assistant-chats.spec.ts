import { api } from "@workspace/api-client";
import {
  carryDraftChat,
  createChatSaver,
  loadKeptThreads,
  rememberDraftChat,
  takeCarriedChat,
  toSavedChat,
} from "./assistant-chats";
import type { AssistantThread } from "./assistant-transcript";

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

const SUBJECT = "data-product:11111111-1111-4111-8111-111111111111";

function thread(
  id: string,
  overrides: Partial<AssistantThread> = {},
): AssistantThread {
  return {
    id,
    title: id,
    messages: [{ id: `${id}-1`, role: "user", content: "Revenue by region" }],
    ...overrides,
  };
}

/** Let the saver's queue run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  list.mockReset();
  save.mockReset();
  save.mockResolvedValue({} as never);
});

describe("toSavedChat", () => {
  it("keeps nothing of a conversation the person has not written in", () => {
    expect(toSavedChat(SUBJECT, thread("a", { messages: [] }))).toBeNull();
    expect(
      toSavedChat(
        SUBJECT,
        thread("a", {
          messages: [{ id: "hi", role: "assistant", content: "Hi" }],
        }),
      ),
    ).toBeNull();
  });

  it("sends the subject, and leaves out what only the screen shows", () => {
    const body = toSavedChat(
      SUBJECT,
      thread("a", {
        messages: [
          {
            id: "q",
            role: "user",
            content: "add revenue",
            pageChangedBefore: true,
          },
        ],
      }),
    );
    expect(body?.subject).toBe(SUBJECT);
    expect(body?.messages[0]).toEqual({
      id: "q",
      role: "user",
      content: "add revenue",
    });
  });

  it("keeps the undo snapshot and a save's outcome", () => {
    const body = toSavedChat(
      SUBJECT,
      thread("a", {
        messages: [
          { id: "q", role: "user", content: "save it" },
          {
            id: "p",
            role: "assistant",
            content: "Here",
            change: {
              actions: [{ type: "set_sql", sql: "SELECT 2" }],
              status: "applied",
              before: {
                state: { typed: "SELECT 1" },
                after: { typed: "SELECT 2" },
              },
              outcome: "Saved.",
            },
          },
        ],
      }),
    );
    expect(body?.messages[1]).toMatchObject({
      change: {
        status: "applied",
        before: { state: { typed: "SELECT 1" }, after: { typed: "SELECT 2" } },
        outcome: "Saved.",
      },
    });
  });

  it("drops a snapshot too large to keep, but keeps the change", () => {
    const big = "x".repeat(400_000);
    const body = toSavedChat(
      SUBJECT,
      thread("a", {
        messages: [
          { id: "q", role: "user", content: "go" },
          {
            id: "p",
            role: "assistant",
            content: "Done",
            change: {
              actions: [{ type: "set_sql", sql: "SELECT 1" }],
              status: "applied",
              before: { state: big },
            },
          },
        ],
      }),
    );
    expect(body?.messages[1]).toMatchObject({ change: { status: "applied" } });
    expect(
      (body?.messages[1] as { change: { before?: unknown } }).change.before,
    ).toBeUndefined();
  });
});

describe("loadKeptThreads", () => {
  it("asks for the subject's chats and reads them back", async () => {
    list.mockResolvedValue([
      {
        id: "a",
        subject: SUBJECT,
        title: "Revenue",
        messages: [{ id: "m", role: "user", content: "Revenue" }],
        createdAt: new Date(1),
        updatedAt: new Date(2),
      },
    ] as never);

    const kept = await loadKeptThreads(SUBJECT);

    expect(list).toHaveBeenCalledWith({ subject: SUBJECT });
    expect(kept).toEqual([
      {
        id: "a",
        title: "Revenue",
        updatedAt: new Date(2),
        messages: [{ id: "m", role: "user", content: "Revenue" }],
      },
    ]);
  });

  it("leaves out a chat it cannot read, and goes on without the server", async () => {
    list.mockResolvedValue([
      {
        id: "bad",
        subject: SUBJECT,
        title: "x",
        messages: [{ role: "robot" }],
        createdAt: new Date(1),
        updatedAt: new Date(1),
      },
    ] as never);
    expect(await loadKeptThreads(SUBJECT)).toEqual([]);

    list.mockRejectedValue(new Error("down"));
    expect(await loadKeptThreads(SUBJECT)).toEqual([]);
  });
});

describe("createChatSaver", () => {
  it("sends a chat once per change, under its own id", async () => {
    const saver = createChatSaver();
    const a = thread("a");

    saver.save(SUBJECT, a);
    saver.save(SUBJECT, a);
    await settle();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0]![0]).toMatchObject({
      id: "a",
      saveAssistantChatDto: { subject: SUBJECT },
    });

    saver.save(SUBJECT, { ...a, title: "changed" });
    await settle();
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("does not send what was loaded, and sends again after a failure", async () => {
    const saver = createChatSaver();
    const a = thread("a");
    saver.markKept(SUBJECT, a);
    saver.save(SUBJECT, a);
    await settle();
    expect(save).not.toHaveBeenCalled();

    const b = thread("b");
    save.mockRejectedValueOnce(new Error("offline"));
    saver.save(SUBJECT, b);
    await settle();
    saver.save(SUBJECT, b);
    await settle();
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("starts over for someone else", async () => {
    const saver = createChatSaver();
    const a = thread("a");
    saver.save(SUBJECT, a);
    await settle();
    saver.reset();
    saver.save(SUBJECT, a);
    await settle();
    expect(save).toHaveBeenCalledTimes(2);
  });
});

describe("a draft's chat", () => {
  it("moves to the product the draft became, as it is when that page opens", () => {
    rememberDraftChat("draft-1", thread("d", { messages: [] }));
    carryDraftChat("draft-1", SUBJECT);
    // The save's outcome lands after the navigation started.
    rememberDraftChat("draft-1", thread("d"));

    expect(takeCarriedChat(SUBJECT)?.id).toBe("d");
    expect(takeCarriedChat(SUBJECT)).toBeNull();
  });

  it("carries nothing the person did not write in", () => {
    rememberDraftChat("draft-2", thread("e", { messages: [] }));
    carryDraftChat("draft-2", SUBJECT);
    expect(takeCarriedChat(SUBJECT)).toBeNull();
  });
});
