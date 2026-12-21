import {
  getCaseStatusBadgeLabel,
  getCaseStatusBadgeTone,
} from "./case-status-badge";
import { STATUS_TONE } from "./status-tone";

describe("case-status-badge", () => {
  it("maps case statuses to labels and tones", () => {
    expect(getCaseStatusBadgeLabel("OPEN")).toBe("cases.statusLabels.OPEN");
    expect(getCaseStatusBadgeLabel("in_progress")).toBe(
      "cases.statusLabels.IN_PROGRESS",
    );
    expect(getCaseStatusBadgeLabel("CLOSED")).toBe("cases.statusLabels.CLOSED");
    expect(getCaseStatusBadgeLabel("ARCHIVED")).toBe(
      "cases.statusLabels.ARCHIVED",
    );
    expect(getCaseStatusBadgeLabel(null)).toBe("cases.statusLabels.OPEN");
    expect(getCaseStatusBadgeTone("CLOSED")).toBe(STATUS_TONE.done);
  });
});
