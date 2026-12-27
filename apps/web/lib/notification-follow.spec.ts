import { nextFollowLevel } from "./notification-follow";

describe("nextFollowLevel", () => {
  it.each([
    // [has a part in it, is told now, click chooses]
    [true, true, "mute"],
    [true, false, null],
    [false, false, "follow"],
    [false, true, null],
  ])("part in it: %s, told: %s -> %s", (participant, receiving, next) => {
    expect(nextFollowLevel({ participant, receiving })).toBe(next);
  });
});
