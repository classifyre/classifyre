import {
  draftOf,
  formatPackage,
  inputNameFor,
  isChanged,
  parsePackage,
  tableNameProblem,
  updateOf,
} from "./workflows";

const saved = {
  id: "w1",
  name: "Revenue",
  description: null,
  revision: 3,
  cells: [{ id: "main", type: "code", source: "ctx.inputs" }],
  inputs: [{ name: "orders", assetId: "a1" }],
  outputs: [{ name: "totals" }],
  packages: ["humanize==4.9"],
  variables: { REGION: "EU" },
  secretNames: ["TOKEN"],
  scheduleEnabled: false,
  scheduleCron: null,
  scheduleTimezone: null,
} as unknown as Parameters<typeof draftOf>[0];

describe("names", () => {
  it("makes a name for the code out of a table's, not yet taken", () => {
    expect(inputNameFor("Order Lines", [])).toBe("order_lines");
    expect(inputNameFor("2026-orders", [{ name: "orders" }])).toBe("orders_2");
    expect(inputNameFor("???", [])).toBe("table");
  });

  it("says what is wrong with one", () => {
    expect(tableNameProblem("", [])).toBe("empty");
    expect(tableNameProblem("Totals", [])).toBe("invalid");
    expect(
      tableNameProblem("totals", [{ name: "totals" }, { name: "totals" }]),
    ).toBe("duplicate");
    expect(tableNameProblem("totals", [{ name: "totals" }])).toBeNull();
  });
});

describe("packages", () => {
  it.each(["humanize", "humanize==4.9", "pandas>=2,<3"])(
    "keeps %s as it was written",
    (text) => expect(formatPackage(parsePackage(text))).toBe(text),
  );
});

describe("the draft", () => {
  it("is unchanged until something is, and unchanged again when put back", () => {
    const draft = draftOf(saved);
    expect(isChanged(draft, saved)).toBe(false);
    const named = { ...draft, name: "Revenue 2" };
    expect(isChanged(named, saved)).toBe(true);
    expect(isChanged({ ...named, name: "Revenue" }, saved)).toBe(false);
  });

  it("runs in Classifyre until a Spark source is chosen", () => {
    const draft = draftOf(saved);
    expect(updateOf(draft, saved).engineSourceId).toBeNull();
    const onSpark = { ...draft, engineSourceId: "s1" };
    expect(isChanged(onSpark, saved)).toBe(true);
    expect(updateOf(onSpark, saved).engineSourceId).toBe("s1");
  });

  it("keeps results in the bucket that was chosen", () => {
    const storage = {
      id: "p1",
      sourceId: "s3",
      sourceName: "Lake",
      sourceType: "S3_COMPATIBLE_STORAGE" as const,
      container: "results",
    };
    const chosen = { ...draftOf(saved), storage };
    expect(isChanged(chosen, saved)).toBe(true);
    expect(updateOf(chosen, saved).storagePlaceId).toBe("p1");
    expect(updateOf(draftOf(saved), saved).storagePlaceId).toBeNull();
  });

  it("sends the revision, and no schedule nobody touched", () => {
    const update = updateOf(draftOf(saved), saved);
    expect(update).toMatchObject({ revision: 3, packages: ["humanize==4.9"] });
    expect(update).not.toHaveProperty("scheduleEnabled");
    expect(JSON.stringify(update)).not.toContain("undefined");
  });
});
