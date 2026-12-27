import {
  sameState,
  describeChange,
  lineDiff,
  modelContent,
  modelHistory,
  notebookText,
  threadTitle,
  undoRedoTargets,
  type AssistantChangeStatus,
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
      save: null,
      result: null,
      workflow: null,
    });
  });

  it("lists the result columns a proposal declares", () => {
    expect(
      describeChange([
        {
          type: "set_result",
          columns: [
            { name: "region", description: "Sales region" },
            { name: "deal_count" },
          ],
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

  it("reads a save", () => {
    expect(
      describeChange([{ type: "save_data_product", intent: "publish" }]).save,
    ).toBe("publish");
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

describe("modelHistory", () => {
  it("leaves out what the chat said itself", () => {
    expect(
      modelHistory([
        message(),
        message({
          id: "n",
          role: "assistant",
          content: "Stopped.",
          note: true,
        }),
        message({ id: "a", role: "assistant", content: "Here." }),
      ]),
    ).toEqual([
      { role: "user", content: "Revenue by region" },
      { role: "assistant", content: "Here." },
    ]);
  });
});

describe("undoRedoTargets", () => {
  const proposal = (id: string, status: AssistantChangeStatus) =>
    message({
      id,
      role: "assistant",
      change: { actions: [], status, before: null },
    });

  it("undoes the newest applied change and redoes the first undone after it", () => {
    expect(
      undoRedoTargets([
        proposal("a", "applied"),
        proposal("b", "applied"),
        proposal("c", "undone"),
        proposal("d", "undone"),
      ]),
    ).toEqual({ undo: 1, redo: 2 });
    expect(undoRedoTargets([proposal("a", "declined")])).toEqual({
      undo: -1,
      redo: -1,
    });
  });
});

describe("lineDiff", () => {
  it("marks the lines a query adds and drops", () => {
    expect(
      lineDiff("SELECT a\nFROM t", "SELECT a, b\nFROM t\nWHERE b > 1"),
    ).toEqual([
      { kind: "removed", text: "SELECT a" },
      { kind: "added", text: "SELECT a, b" },
      { kind: "same", text: "FROM t" },
      { kind: "added", text: "WHERE b > 1" },
    ]);
  });

  it("shows every line as new when there was no query", () => {
    expect(lineDiff("", "SELECT 1")).toEqual([
      { kind: "added", text: "SELECT 1" },
    ]);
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

describe("a workflow change", () => {
  const change = (check: object, status: "applied" | "declined") => ({
    id: "m1",
    role: "assistant" as const,
    content: "Here.",
    change: {
      actions: [
        {
          type: "set_workflow" as const,
          cells: [{ id: "a", type: "code" as const, source: "ctx.inputs" }],
          check,
        },
      ],
      status,
    },
  });

  it("tells the model how its test went, and shows it declined code", () => {
    const [history] = modelHistory([
      change({ status: "failed", note: "KeyError" }, "declined"),
    ] as never);
    expect(history?.content).toContain("Its test run failed: KeyError");
    expect(history?.content).toContain("ctx.inputs");
  });
});

describe("a proposal of metrics", () => {
  it("is told to the model until it is in the draft, without its numbers", () => {
    const message = (status: "applied" | "declined") => ({
      id: "m1",
      role: "assistant" as const,
      content: "Here.",
      change: {
        actions: [
          {
            type: "set_product_metrics" as const,
            metrics: [{ name: "revenue", label: "Revenue", description: "R" }],
            check: {
              status: "open",
              note: "Somebody else checks it",
              values: [{ name: "revenue", value: 4711 }],
            },
          },
        ],
        status,
      },
    });
    const [declined] = modelHistory([message("declined")] as never);
    expect(declined?.content).toContain('"name":"revenue"');
    expect(declined?.content).toContain("Somebody else checks it");
    expect(declined?.content).not.toContain("4711");
    const [applied] = modelHistory([message("applied")] as never);
    expect(applied?.content).not.toContain('"name":"revenue"');
  });
});

describe("notebookText", () => {
  it("reads a notebook as one text, words as comments", () => {
    expect(
      notebookText([
        { type: "markdown", source: "Load\nit" },
        { type: "code", source: "x = 1\n" },
      ]),
    ).toBe("# Load\n# it\n\nx = 1");
  });
});
