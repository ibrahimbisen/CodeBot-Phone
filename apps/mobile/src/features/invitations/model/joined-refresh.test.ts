import { describe, expect, it, vi } from "vitest";
import { refreshAfterJoin } from "./joined-refresh";

const wait = async () => undefined;

describe("the list of servers after an accepted invitation", () => {
  it("is read one time when it works", async () => {
    const refresh = vi.fn(async () => undefined);
    await refreshAfterJoin({ refresh, listed: () => false, wait });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("is read again until it works, and the accept does not fail", async () => {
    const refresh = vi.fn(async () => undefined);
    refresh.mockRejectedValueOnce(new Error("offline")).mockRejectedValueOnce(new Error("offline"));
    await refreshAfterJoin({ refresh, listed: () => false, wait });
    await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(3));
  });

  it("is not read again when another read already has the server", async () => {
    const refresh = vi.fn(async () => undefined);
    refresh.mockRejectedValueOnce(new Error("offline"));
    await refreshAfterJoin({ refresh, listed: () => true, wait });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
