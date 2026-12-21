import { splitTicks } from "./ticked-text";

describe("splitTicks", () => {
  it("separates `names` from the text around them", () => {
    expect(splitTicks("`margin_pct` has no source yet.")).toEqual([
      { code: true, text: "margin_pct" },
      { code: false, text: " has no source yet." },
    ]);
  });

  it("leaves text without a pair of ticks alone", () => {
    expect(splitTicks('Data Product slug "x" already exists.')).toEqual([
      { code: false, text: 'Data Product slug "x" already exists.' },
    ]);
    expect(splitTicks("one ` tick")).toEqual([
      { code: false, text: "one ` tick" },
    ]);
  });
});
