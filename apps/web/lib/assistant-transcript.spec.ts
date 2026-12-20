import {
  sameState,
  describeChange,
  mentionsInMessage,
  modelContent,
  newThread,
  threadTitle,
  withKeptThreads,
  type AssistantMention,
  type AssistantThread,
  type AssistantTranscriptMessage,
} from "./assistant-transcript";

const message = (
  overrides: Partial<AssistantTranscriptMessage> = {},
): AssistantTranscriptMessage => ({
  id: "m",
  role: "user",
  content: "Revenue by region",
  ...overrides,
});

const thread = (
  id: string,
  messages: AssistantTranscriptMessage[] = [message()],
): AssistantThread => ({
  id,
  title: id,
  messages,
  pendingConfirmation: null,
  uploadedFiles: [],
});

describe("describeChange", () => {
  it("shows the query and the fields a proposal would put on the page", () => {
    expect(
      describeChange([
        { type: "set_sql", sql: "SELECT 1" },
        {
          type: "patch_fields",
          patches: [
            { path: "name", value: "Orders" },
            { path: "domains", value: ["Sales", "Finance"] },
            { path: "glossary", value: [{ term: "Revenue" }] },
          ],
        },
      ]),
    ).toEqual({
      sql: "SELECT 1",
      fields: [
        { label: "name", value: "Orders" },
        { label: "domains", value: "Sales, Finance" },
        { label: "glossary", value: "Revenue" },
      ],
      opensDesigner: false,
      result: null,
    });
  });

  it("lists the result columns a proposal declares", () => {
    expect(
      describeChange([
        {
          type: "set_result",
          columns: [{ name: "region", description: "Sales region" }, { name: "deal_count" }],
          remove: ["stage"],
        },
      ]).result,
    ).toEqual({
      columns: [
        { name: "region", description: "Sales region" },
        { name: "deal_count", description: null },
      ],
      removed: ["stage"],
    });
  });

  it("shows a draft that opens the designer, with its own query", () => {
    expect(
      describeChange([
        {
          type: "start_data_product",
          name: "Revenue",
          domains: ["Finance"],
          sql: "SELECT 2",
        },
      ]),
    ).toEqual({
      sql: "SELECT 2",
      fields: [
        { label: "name", value: "Revenue" },
        { label: "domains", value: "Finance" },
      ],
      opensDesigner: true,
      result: null,
    });
  });
});

describe("modelContent", () => {
  it("tells the model what a proposal that is not on the page was", () => {
    const content = modelContent(
      message({
        role: "assistant",
        content: "Here is a query.",
        change: {
          actions: [{ type: "set_sql", sql: "SELECT 1" }],
          status: "declined",
          before: null,
        },
      }),
    );

    expect(content).toContain("Proposal declined");
    expect(content).toContain("The proposed SQL was:\nSELECT 1");
  });

  it("leaves an applied proposal to the page, and a plain message as it is", () => {
    expect(modelContent(message())).toBe("Revenue by region");
    expect(
      modelContent(
        message({
          change: {
            actions: [{ type: "set_sql", sql: "SELECT 1" }],
            status: "applied",
            before: null,
          },
        }),
      ),
    ).not.toContain("SELECT 1");
  });
});

describe("threadTitle", () => {
  it("is the first thing the person asked, shortened", () => {
    expect(threadTitle([])).toBe("New chat");
    expect(threadTitle([message({ content: "a".repeat(60) })])).toBe(
      `${"a".repeat(48)}…`,
    );
  });
});

describe("mentionsInMessage", () => {
  const mention = (token: string): AssistantMention => ({
    token,
    label: token,
    group: "cells",
    body: "",
  });

  it("does not take @cell:1 for @cell:12", () => {
    const found = mentionsInMessage("rewrite @cell:12 now", [
      mention("@cell:1"),
      mention("@cell:12"),
    ]);

    expect(found.map((entry) => entry.token)).toEqual(["@cell:12"]);
  });
});

describe("withKeptThreads", () => {
  const kept = (id: string) => ({
    id,
    title: id,
    messages: [message()],
    pendingConfirmation: null,
  });

  it("puts the chats somebody left in place of one nobody wrote in", () => {
    const empty = newThread();

    const merged = withKeptThreads([kept("a"), kept("b")], {
      threads: [empty],
      activeThreadId: empty.id,
    });

    expect(merged.threads.map((entry) => entry.id)).toEqual(["a", "b"]);
    expect(merged.activeThreadId).toBe("b");
  });

  it("puts them in front of what was written meanwhile, and leaves that chat in view", () => {
    const writing = thread("now");

    const merged = withKeptThreads([kept("a"), kept("now")], {
      threads: [writing],
      activeThreadId: "now",
    });

    expect(merged.threads.map((entry) => entry.id)).toEqual(["a", "now"]);
    expect(merged.threads[1]).toBe(writing);
    expect(merged.activeThreadId).toBe("now");
  });

  it("changes nothing when everything kept is already here", () => {
    const current = { threads: [thread("a")], activeThreadId: "a" };

    expect(withKeptThreads([kept("a")], current)).toBe(current);
  });
});

describe("sameState", () => {
  it("ignores the order keys come back in", () => {
    expect(
      sameState(
        { fields: [{ path: "description", value: "x" }], canvas: null },
        { canvas: null, fields: [{ value: "x", path: "description" }] },
      ),
    ).toBe(true);
  });

  it("tells a field someone changed since", () => {
    expect(
      sameState(
        { fields: [{ path: "description", value: "x" }] },
        { fields: [{ path: "description", value: "y" }] },
      ),
    ).toBe(false);
  });
});
