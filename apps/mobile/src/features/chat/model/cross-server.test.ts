import type { AgentExchangeSummary, QueueDeliveryStatus } from "@codebot/contracts/ipc";
import { describe, expect, it } from "vitest";
import { mayCrossServers, peerNames, remoteAddresses, remoteDelivery } from "./cross-server";

function exchange(
  direction: "incoming" | "outgoing",
  other: string,
  status: QueueDeliveryStatus = "completed",
): AgentExchangeSummary {
  const recipient = direction === "outgoing" ? other : "chief";
  return {
    direction,
    messageId: "m",
    senderAgentId: direction === "outgoing" ? "chief" : other,
    recipientAgentIds: [recipient],
    replyToMessageId: null,
    deliveries: [{ id: "d", recipientAgentId: recipient, status, position: null, error: null }],
  };
}

describe("messages between servers", () => {
  it("tells another server from the server of the chat", () => {
    expect(remoteAddresses(exchange("incoming", "nova@studio"), "home")).toEqual([
      { id: "nova@studio", agentId: "nova", serverId: "studio" },
    ]);
    expect(remoteAddresses(exchange("outgoing", "nova@studio"), "home")).toHaveLength(1);
    expect(remoteAddresses(exchange("outgoing", "nova@home"), "home")).toEqual([]);
    expect(remoteAddresses(exchange("incoming", "research"), "home")).toEqual([]);
    expect(mayCrossServers(exchange("incoming", "research"))).toBe(false);
  });

  it("reads the kept names only when they are whole", () => {
    const summary = exchange("incoming", "nova@studio");
    expect(peerNames(summary, "nova@studio")).toEqual({});
    const named = { ...summary, peers: [{ id: "nova@studio", name: "Nova", server: "Studio PC" }] };
    expect(peerNames(named, "nova@studio")).toEqual({ name: "Nova", server: "Studio PC" });
    expect(peerNames({ ...summary, peers: [null, { id: "nova@studio", name: 3 }] }, "nova@studio")).toEqual({});
    expect(peerNames({ ...summary, peers: "x" }, "nova@studio")).toEqual({});
  });

  it("says when a sent message waits or failed", () => {
    expect(remoteDelivery(exchange("outgoing", "nova@studio", "queued"), "home")?.state).toBe("waiting");
    expect(remoteDelivery(exchange("outgoing", "nova@studio", "failed"), "home")?.state).toBe("failed");
    expect(remoteDelivery(exchange("outgoing", "nova@studio"), "home")).toBeNull();
    expect(remoteDelivery(exchange("outgoing", "research", "queued"), "home")).toBeNull();
  });
});
