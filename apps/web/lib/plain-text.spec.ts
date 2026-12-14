import { plainText } from "./plain-text";

describe("plainText", () => {
  it("drops marks and keeps the words", () => {
    expect(
      plainText(
        "## Plan\n\n- **Act first:** see [the list](https://x.test) `now`",
      ),
    ).toBe("Plan\n\nAct first: see the list now");
  });

  it("keeps underscores inside names", () => {
    expect(plainText("Marked in nis2_criticality, _not_ elsewhere")).toBe(
      "Marked in nis2_criticality, not elsewhere",
    );
  });

  it("writes a table as its cells", () => {
    expect(
      plainText("| Agreed | Set |\n| --- | --- |\n| No names | hash |").trim(),
    ).toBe("Agreed · Set\n\nNo names · hash");
  });

  it("takes an empty text", () => expect(plainText(undefined)).toBe(""));
});
