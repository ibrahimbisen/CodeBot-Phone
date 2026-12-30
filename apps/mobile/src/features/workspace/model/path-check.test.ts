import { describe, expect, it } from "vitest";
import {
  judgePath,
  PATH_CHECK_INTERVAL_MS,
  type PathSample,
  SILENT_PATH_DEAD_MS,
  SLOW_ANSWER_LIMIT_MS,
} from "../../../../../../packages/team-client/src/remote-path-check";

const check = (rttMs: number | null, fresh = false) => ({ rttMs, fresh, limitMs: SLOW_ANSWER_LIMIT_MS });

function samples(
  seconds: number,
  bytes: (second: number) => number,
  pair: (second: number) => string | null = () => "a",
) {
  return Array.from(
    { length: seconds + 1 },
    (_, second): PathSample => ({
      at: second * PATH_CHECK_INTERVAL_MS,
      pairId: pair(second),
      bytesReceived: bytes(second),
    }),
  );
}

describe("the check of the path to the server", () => {
  it("waits at least 4 s before a repair", () => {
    expect(
      judgePath(
        check(50),
        samples(3, () => 100),
      ),
    ).toBe("alive");
    expect(
      judgePath(
        check(50),
        samples(4, () => 100),
      ),
    ).toBe("silent");
  });

  it("gives a slow path up to 10 s before a repair", () => {
    expect(
      judgePath(
        check(2_500),
        samples(7, () => 100),
      ),
    ).toBe("alive");
    expect(
      judgePath(
        check(2_500),
        samples(8, () => 100),
      ),
    ).toBe("silent");
    expect(
      judgePath(
        check(20_000),
        samples(10, () => 100),
      ),
    ).toBe("silent");
  });

  it("gives a new path 10 s", () => {
    expect(
      judgePath(
        check(50, true),
        samples(9, () => 100),
      ),
    ).toBe("alive");
    expect(
      judgePath(
        check(50, true),
        samples(10, () => 100),
      ),
    ).toBe("silent");
  });

  it("does not repair a path while data comes in slowly", () => {
    expect(
      judgePath(
        check(50),
        samples(59, (second) => 100 + Math.floor(second / 3)),
      ),
    ).toBe("alive");
  });

  it("ends the wait after 60 s without an answer", () => {
    expect(
      judgePath(
        check(50),
        samples(60, (second) => 100 + second),
      ),
    ).toBe("dead");
  });

  it("gives a silent path 20 s for its repair", () => {
    const dead = SILENT_PATH_DEAD_MS / PATH_CHECK_INTERVAL_MS;
    expect(
      judgePath(
        check(50),
        samples(dead - 1, () => 100),
      ),
    ).toBe("silent");
    expect(
      judgePath(
        check(50),
        samples(dead, () => 100),
      ),
    ).toBe("dead");
  });

  it("starts the time again when a repair finds another path", () => {
    const moved = samples(
      19,
      (second) => (second < 15 ? 100 : 20),
      (second) => (second < 15 ? "a" : "b"),
    );
    expect(judgePath(check(50), moved)).toBe("silent");
    expect(judgePath(check(50), moved.slice(0, 18))).toBe("alive");
  });
});
