import { createDraftAutosave, type DraftSaveState } from "./draft-autosave";

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function harness(
  save: (content: string, base: number) => Promise<{ version: number }>,
) {
  const states: DraftSaveState[] = [];
  const autosave = createDraftAutosave<string, { version: number }>({
    version: 3,
    save,
    isConflict: async (error) => error === "conflict",
    onState: (state) => states.push(state),
    onSaved: () => undefined,
    delayMs: 5,
  });
  return { autosave, states };
}

describe("createDraftAutosave", () => {
  it("saves one after the other, each from the version before", async () => {
    const calls: [string, number][] = [];
    let release: () => void = () => undefined;
    const { autosave } = harness(async (content, base) => {
      calls.push([content, base]);
      if (calls.length === 1) {
        await new Promise<void>((resolve) => (release = resolve));
      }
      return { version: base + 1 };
    });
    autosave.change("a");
    const done = autosave.flush();
    await tick();
    autosave.change("b");
    autosave.change("c");
    release();
    expect(await done).toBe(true);
    expect(calls).toEqual([
      ["a", 3],
      ["c", 4],
    ]);
  });

  it("stops writing once someone else saved", async () => {
    let calls = 0;
    const { autosave, states } = harness(async () => {
      calls++;
      throw "conflict";
    });
    autosave.change("a");
    expect(await autosave.flush()).toBe(false);
    autosave.change("b");
    expect(await autosave.flush()).toBe(false);
    expect(calls).toBe(1);
    expect(states.at(-1)).toBe("conflict");
  });

  it("keeps a change that failed to save and sends it again", async () => {
    const sent: string[] = [];
    const { autosave, states } = harness(async (content, base) => {
      sent.push(content);
      if (sent.length === 1) throw new Error("offline");
      return { version: base + 1 };
    });
    autosave.change("a");
    expect(await autosave.flush()).toBe(false);
    expect(states.at(-1)).toBe("error");
    expect(await autosave.flush()).toBe(true);
    expect(sent).toEqual(["a", "a"]);
  });
});
