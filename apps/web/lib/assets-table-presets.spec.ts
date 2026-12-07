import { ASSETS_TABLE_PRESETS } from "@/lib/assets-table-presets";

describe("the Explore tab's asset list", () => {
  it("shows every column and filter of the scanned list, under the map", () => {
    expect(ASSETS_TABLE_PRESETS.explore.columns).toEqual(ASSETS_TABLE_PRESETS.all.columns);
    expect(ASSETS_TABLE_PRESETS.explore.controls).toEqual(ASSETS_TABLE_PRESETS.all.controls);
  });
});
