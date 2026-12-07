import { squareReach, squareRun } from "./square-perimeter";

describe("a run along a square's border", () => {
  it("starts at the top's middle and goes clockwise, turning at the corners", () => {
    expect(squareRun(0, 0, 10, 0, 0.25)).toEqual([
      { x: 0, y: -10 },
      { x: 10, y: -10 },
      { x: 10, y: 0 },
    ]);
  });

  it("covers the whole border for a full run, ending where it began", () => {
    const run = squareRun(0, 0, 10, 0, 1);
    expect(run[0]).toEqual({ x: 0, y: -10 });
    expect(run[run.length - 1]).toEqual({ x: 0, y: -10 });
    expect(run).toHaveLength(6);
  });

  it("takes a share in the middle of a side", () => {
    expect(squareRun(0, 0, 10, 0.25, 0.5)).toEqual([
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ]);
  });
});

describe("how far a square reaches in a direction", () => {
  it("is its half side straight across and more towards a corner", () => {
    expect(squareReach(1, 0, 10)).toBeCloseTo(10);
    expect(squareReach(0, -1, 10)).toBeCloseTo(10);
    expect(squareReach(Math.SQRT1_2, Math.SQRT1_2, 10)).toBeCloseTo(10 * Math.SQRT2);
  });
});
