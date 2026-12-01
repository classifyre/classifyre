import { canClassifyColumns, judgesWholeTable } from "./detector-kind";

/** Mirrors the API (governance-rules.ts, custom-detectors.service.ts). */
describe("which detectors can protect columns", () => {
  it.each([
    ["REGEX", true, false],
    ["CODE_DETECTOR", true, true],
    ["TAG", true, true],
    ["LLM", true, true],
    ["DECISION", true, true],
    ["TEXT_CLASSIFICATION", true, true],
    ["IMAGE_CLASSIFICATION", false, true],
    ["OBJECT_DETECTION", false, true],
  ])("%s: a level %s, whole tables %s", (type, level, wholeTable) => {
    expect(canClassifyColumns({ type })).toBe(level);
    expect(judgesWholeTable({ type })).toBe(wholeTable);
  });

  it("GLiNER judges whole tables only when it finds no entities", () => {
    const entities = { person: {} };
    expect(judgesWholeTable({ type: "GLINER2", entities })).toBe(false);
    expect(judgesWholeTable({ entities })).toBe(false);
    expect(judgesWholeTable({ type: "GLINER2", entities: {} })).toBe(true);
    expect(judgesWholeTable({ type: "GLINER2" })).toBe(true);
  });
});
