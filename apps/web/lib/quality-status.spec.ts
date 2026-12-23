import { qualityTone, shownMeasure } from "./quality-status";

describe("qualityTone", () => {
  const good = { failing: 0, unmeasured: 0, score: 100 };

  it("is green only when every check was measured and passed", () => {
    expect(qualityTone(good)).toBe("done");
    expect(qualityTone({ ...good, score: null })).toBe("idle");
    expect(qualityTone({ ...good, failing: 1, score: 80 })).toBe("error");
  });

  it("is never green while a check could not be measured", () => {
    expect(qualityTone({ ...good, unmeasured: 1 })).toBe("progress");
    expect(qualityTone({ failing: 0, unmeasured: 1, score: null })).toBe(
      "progress",
    );
    // What fails is told first.
    expect(qualityTone({ failing: 1, unmeasured: 1, score: 50 })).toBe("error");
  });
});

describe("shownMeasure", () => {
  it("never says 0 for a value that is not", () => {
    expect(shownMeasure(0)).toBe("0");
    expect(shownMeasure(0.004)).toBe("<0.01");
    expect(shownMeasure(-0.004)).toBe(">-0.01");
    expect(shownMeasure(0.0449)).toBe("0.04");
    expect(shownMeasure(30.256)).toBe("30.26");
    expect(shownMeasure(12)).toBe("12");
    expect(shownMeasure(null)).toBe("—");
  });
});
