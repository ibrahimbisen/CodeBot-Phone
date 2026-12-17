import { describe, expect, it } from "vitest";
import { hostSendsSummary } from "./live-activity-summary-host";

const minimum = { major: 0, minor: 80, build: 330 };

describe("hostSendsSummary", () => {
  it("accepts the first release and newer ones", () => {
    expect(hostSendsSummary("0.80.330", minimum)).toBe(true);
    expect(hostSendsSummary("0.80.400", minimum)).toBe(true);
    expect(hostSendsSummary("0.81.0", minimum)).toBe(true);
    expect(hostSendsSummary("1.0.0", minimum)).toBe(true);
  });

  it("refuses older and unknown versions", () => {
    expect(hostSendsSummary("0.80.329", minimum)).toBe(false);
    expect(hostSendsSummary("0.79.999", minimum)).toBe(false);
    expect(hostSendsSummary(undefined, minimum)).toBe(false);
    expect(hostSendsSummary("dev", minimum)).toBe(false);
  });
});
