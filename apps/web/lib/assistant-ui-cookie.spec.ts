import {
  assistantUiCookieName,
  decodeAssistantUi,
  EMPTY_ASSISTANT_UI,
  encodeAssistantUi,
  MAX_REMEMBERED_THREADS,
  rememberThread,
} from "./assistant-ui-cookie";

describe("assistant UI cookie", () => {
  it("keeps open, dock, where it floated and the chat in front", () => {
    const state = {
      open: true,
      dock: "floating" as const,
      rect: { x: 10.4, y: 20, width: 400, height: 600 },
      threads: { "data-product:dp-1": "thread-1" },
    };
    expect(decodeAssistantUi(encodeAssistantUi(state))).toEqual({
      ...state,
      rect: { x: 10, y: 20, width: 400, height: 600 },
    });
  });

  it("reads nothing it does not understand as the defaults", () => {
    expect(decodeAssistantUi(undefined)).toEqual(EMPTY_ASSISTANT_UI);
    expect(decodeAssistantUi("not json")).toEqual(EMPTY_ASSISTANT_UI);
    expect(
      decodeAssistantUi(encodeURIComponent(JSON.stringify({ v: 99, o: 1 }))),
    ).toEqual(EMPTY_ASSISTANT_UI);
    expect(
      decodeAssistantUi(
        encodeURIComponent(
          JSON.stringify({ v: 1, o: 1, r: [1, "x", 3, 4], t: { a: 5, b: "c" } }),
        ),
      ),
    ).toEqual({ open: true, dock: "docked", rect: null, threads: { b: "c" } });
  });

  it("remembers the most recent subjects only, the latest last", () => {
    let threads: Record<string, string> = {};
    for (let i = 0; i < MAX_REMEMBERED_THREADS + 3; i++) {
      threads = rememberThread(threads, `s${i}`, `t${i}`);
    }
    threads = rememberThread(threads, "s5", "again");
    const keys = Object.keys(threads);
    expect(keys).toHaveLength(MAX_REMEMBERED_THREADS);
    expect(keys.at(-1)).toBe("s5");
    expect(threads.s0).toBeUndefined();
  });

  it("names one cookie per person and workspace, in cookie-safe text", () => {
    expect(assistantUiCookieName("u:1", "acme corp")).toBe(
      "classifyre-assistant.acme_corp.u_1",
    );
  });
});
