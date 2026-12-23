import { clampCount, clampWeight, presetOf, STRICTNESS, withDuplicateMin, withRelatedMin } from "./duplicate-settings";

describe("duplicate settings", () => {
  it("recognises a preset by its numbers, and own numbers as none", () => {
    expect(presetOf({ relatedMin: 0.3, duplicateMin: 0.6 })).toBe("balanced");
    expect(presetOf(STRICTNESS.strict)).toBe("strict");
    // Slider steps are floats: 0.15 + 0.3 is not exactly 0.45.
    expect(presetOf({ relatedMin: 0.2, duplicateMin: 0.15 + 0.3 })).toBe("loose");
    expect(presetOf({ relatedMin: 0.3, duplicateMin: 0.65 })).toBeNull();
  });

  it("never lets related ask for more than duplicate", () => {
    expect(withRelatedMin(STRICTNESS.balanced, 0.7)).toEqual({ relatedMin: 0.7, duplicateMin: 0.7 });
    expect(withDuplicateMin(STRICTNESS.balanced, 0.2)).toEqual({ relatedMin: 0.2, duplicateMin: 0.2 });
    expect(withRelatedMin(STRICTNESS.balanced, 0.4)).toEqual({ relatedMin: 0.4, duplicateMin: 0.6 });
  });

  it("holds numbers to what the API accepts", () => {
    expect([clampCount(1), clampCount(50.4), clampCount(1e9), clampCount(NaN)]).toEqual([2, 50, 2000, 2]);
    expect([clampWeight(-1), clampWeight(101)]).toEqual([0, 100]);
  });
});
