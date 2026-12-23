import { ASSETS_TABLE_PRESETS } from "./assets-table-presets";

describe("the filters over the Explore map", () => {
  it("are the scanned list's, less what the map itself is for", () => {
    // Source and schema are the map's levels; the export goes with the full list.
    const own = ["source", "schema", "export"];
    expect(ASSETS_TABLE_PRESETS.explore.controls).toEqual(
      ASSETS_TABLE_PRESETS.all.controls.filter((control) => !own.includes(control)),
    );
  });
});
