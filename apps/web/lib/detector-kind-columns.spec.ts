import { findsColumns, resolveDetectorKind } from "./detector-kind";

/** Mirrors the API's COLUMN_DETECTOR_TYPES (custom-detectors.service.ts). */
describe("findsColumns", () => {
  it.each([
    ["REGEX", true],
    ["GLINER2", true],
    ["CODE_DETECTOR", true],
    ["TAG", false],
    ["LLM", false],
    ["DECISION", false],
    ["TEXT_CLASSIFICATION", false],
  ])("%s → %s", (type, want) => {
    expect(findsColumns(resolveDetectorKind({ type }))).toBe(want);
  });
});
