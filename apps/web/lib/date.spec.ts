import {
  clockHour,
  getDateFormattingPreferences,
  setDateFormattingPreferences,
} from "./date";

describe("clockHour", () => {
  const before = getDateFormattingPreferences();
  afterEach(() => setDateFormattingPreferences(before));

  it.each([
    [0, "12", "am"],
    [9, "9", "am"],
    [12, "12", "pm"],
    [15, "3", "pm"],
  ])("writes %i on the 12-hour clock", (hour, shown, suffix) => {
    setDateFormattingPreferences({ ...before, timeFormat: "TWELVE_HOUR" });
    expect(clockHour(hour, 30)).toEqual({ hour: shown, suffix });
  });

  it("writes the full time on the 24-hour clock", () => {
    setDateFormattingPreferences({ ...before, timeFormat: "TWENTY_FOUR_HOUR" });
    expect(clockHour(9, 5)).toEqual({ hour: "09:05", suffix: "" });
  });
});
