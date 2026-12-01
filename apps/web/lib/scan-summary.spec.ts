import { formatBytes, scanSummary } from "./scan-summary";

describe("scanSummary", () => {
  it("adds up the live tables a query read", () => {
    expect(
      scanSummary([
        {
          table: "lab.indexes.movies",
          requests: 1,
          rows: 632,
          pushed: ["genre = 'Drama'", "year >= 2015"],
        },
        { table: "lab.nodes.person", requests: 1, rows: 50, pushed: [] },
      ]),
    ).toEqual({
      tables: 2,
      requests: 2,
      rows: 682,
      details: [
        {
          table: "lab.indexes.movies",
          requests: 1,
          rows: 632,
          pushed: "genre = 'Drama', year >= 2015",
        },
        { table: "lab.nodes.person", requests: 1, rows: 50, pushed: "" },
      ],
    });
  });

  it("shows the bytes a source reports, and never 0 for unknown", () => {
    const table = (extra: object) =>
      scanSummary([
        { table: "t", requests: 1, rows: 1, pushed: [], ...extra },
      ])?.details[0];
    expect(table({ bytesProcessed: 1536, bytesBilled: 10485760 })).toMatchObject(
      { processed: "1.5 KiB", billed: "10 MiB" },
    );
    expect(table({ bytesBilled: 0 })).toMatchObject({ billed: "0 B" });
    expect(table({ bytesBilled: 0 })).not.toHaveProperty("processed");
    expect(table({})).not.toHaveProperty("billed");
  });

  it("formats bytes in binary units", () => {
    expect(
      [0, 1023, 1024, 10 * 1024 ** 3, 5 * 1024 ** 5].map(formatBytes),
    ).toEqual(["0 B", "1023 B", "1 KiB", "10 GiB", "5120 TiB"]);
  });

  it("says nothing for a query without live tables", () => {
    expect(scanSummary([])).toBeNull();
    expect(scanSummary(undefined)).toBeNull();
  });
});
