import { isAppPath } from "./notification-display";

describe("isAppPath", () => {
  it.each([
    ["/finance/scans/r1?tab=log", true],
    ["//evil.test", false],
    ["/\\evil.test", false],
    ["/\t/evil.test", false],
    ["https://evil.test", false],
    ["javascript:alert(1)", false],
    [null, false],
  ])("%s -> %s", (path, expected) => {
    expect(isAppPath(path)).toBe(expected);
  });
});
