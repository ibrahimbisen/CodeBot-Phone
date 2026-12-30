import { sourceText } from "@codebot/i18n/source";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConnectionWaits } from "./connection-waits";

const inBackground = () => new Error(sourceText("error.remote.appInBackground"));

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function waits() {
  const connection = new ConnectionWaits();
  connection.setLink("a", "online");
  return connection;
}

describe("a read that a break stopped", () => {
  it("runs again after the return from the background", async () => {
    const connection = waits();
    const read = vi.fn<() => Promise<string>>().mockRejectedValueOnce(inBackground()).mockResolvedValue("messages");
    connection.setActive(false);
    const result = connection.readAgainAfterBreak("a", read);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(read).toHaveBeenCalledOnce();
    connection.setActive(true);
    await expect(result).resolves.toBe("messages");
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("waits while the server reconnects", async () => {
    const connection = waits();
    const read = vi.fn<() => Promise<string>>().mockRejectedValueOnce(inBackground()).mockResolvedValue("messages");
    connection.setLink("a", "reconnecting");
    const result = connection.readAgainAfterBreak("a", read);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(read).toHaveBeenCalledOnce();
    connection.setLink("a", "online");
    await expect(result).resolves.toBe("messages");
  });

  it("fails when the server is offline", async () => {
    const connection = waits();
    const read = vi.fn<() => Promise<string>>().mockRejectedValue(inBackground());
    connection.setLink("a", "reconnecting");
    const result = connection.readAgainAfterBreak("a", read);
    const failed = expect(result).rejects.toThrow(inBackground().message);
    await vi.advanceTimersByTimeAsync(1_000);
    connection.setLink("a", "offline");
    await failed;
    expect(read).toHaveBeenCalledOnce();
  });

  it("stops after three repeats", async () => {
    const read = vi.fn<() => Promise<string>>().mockRejectedValue(inBackground());
    const failed = expect(waits().readAgainAfterBreak("a", read)).rejects.toThrow(inBackground().message);
    await vi.advanceTimersByTimeAsync(10_000);
    await failed;
    expect(read).toHaveBeenCalledTimes(4);
  });

  it("does not repeat a read that the server refused", async () => {
    const read = vi.fn<() => Promise<string>>().mockRejectedValue(new Error("Not found."));
    await expect(waits().readAgainAfterBreak("a", read)).rejects.toThrow("Not found.");
    expect(read).toHaveBeenCalledOnce();
  });
});

describe("a request during a repair", () => {
  it("waits for the end of the repair", async () => {
    const connection = waits();
    const sent = vi.fn();
    connection.setRepairing("a", true);
    void connection.whenConnected("a").then(sent);
    connection.settle("a", null);
    await vi.advanceTimersByTimeAsync(0);
    expect(sent).not.toHaveBeenCalled();
    connection.setRepairing("a", false);
    await vi.advanceTimersByTimeAsync(0);
    expect(sent).toHaveBeenCalledOnce();
  });

  it("fails when the server is removed", async () => {
    const connection = waits();
    connection.setRepairing("a", true);
    const waiting = connection.whenConnected("a");
    connection.drop("a", new Error("Removed."));
    await expect(waiting).rejects.toThrow("Removed.");
    await expect(connection.whenConnected("a")).resolves.toBeUndefined();
  });
});
