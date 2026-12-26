import type { AgentExchangeSummary, QueueDeliveryStatus } from "@codebot/contracts/ipc";

/**
 * Messages between agents on different servers. A computer names an agent of another server
 * `agentId@serverId`. A raw id of this form is never a text for the user.
 */
export interface RemoteAgentAddress {
  id: string;
  agentId: string;
  serverId: string;
}

export function remoteAgentAddress(id: string, chatServerId: string): RemoteAgentAddress | null {
  const at = id.indexOf("@");
  if (at <= 0 || at === id.length - 1) return null;
  const serverId = id.slice(at + 1);
  return serverId === chatServerId ? null : { id, agentId: id.slice(0, at), serverId };
}

function exchangeIds(exchange: AgentExchangeSummary): string[] {
  return exchange.direction === "incoming" ? [exchange.senderAgentId] : exchange.recipientAgentIds;
}

export function remoteAddresses(exchange: AgentExchangeSummary, chatServerId: string): RemoteAgentAddress[] {
  return exchangeIds(exchange).flatMap((id) => remoteAgentAddress(id, chatServerId) ?? []);
}

export function mayCrossServers(exchange: AgentExchangeSummary): boolean {
  return exchangeIds(exchange).some((id) => id.includes("@"));
}

/** The names the message keeps for an agent of another server. A message of an older computer has none. */
export function peerNames(exchange: object, id: string): { name?: string; server?: string } {
  const peers: unknown = "peers" in exchange ? exchange.peers : undefined;
  if (!Array.isArray(peers)) return {};
  for (const peer of peers) {
    if (typeof peer !== "object" || peer === null || !("id" in peer) || peer.id !== id) continue;
    return {
      ...("name" in peer && typeof peer.name === "string" && peer.name.trim() ? { name: peer.name.trim() } : {}),
      ...("server" in peer && typeof peer.server === "string" && peer.server.trim()
        ? { server: peer.server.trim() }
        : {}),
    };
  }
  return {};
}

/**
 * The names to show: the agent as the message keeps it, the server as the phone knows it. Each falls
 * back to the other source, so a server that the phone does not have still has its names.
 */
export function remoteNames(
  exchange: object | undefined,
  id: string,
  known: { agent: string | undefined; server: string | undefined },
): { agent: string | undefined; server: string | undefined } {
  const kept = exchange ? peerNames(exchange, id) : {};
  return { agent: kept.name ?? known.agent, server: known.server ?? kept.server };
}

export type RemoteDeliveryState = "waiting" | "failed" | "cancelled";

/** What a sent message still has to say about its delivery to other servers. */
export function remoteDelivery(
  exchange: AgentExchangeSummary,
  chatServerId: string,
): { state: RemoteDeliveryState; error: string | null } | null {
  if (exchange.direction !== "outgoing") return null;
  const deliveries = exchange.deliveries.filter(
    (delivery) => remoteAgentAddress(delivery.recipientAgentId, chatServerId) !== null,
  );
  const first = (...statuses: QueueDeliveryStatus[]) =>
    deliveries.find((delivery) => statuses.includes(delivery.status));
  const failed = first("failed", "interrupted");
  if (failed) return { state: "failed", error: failed.error };
  if (first("queued")) return { state: "waiting", error: null };
  if (first("cancelled")) return { state: "cancelled", error: null };
  return null;
}
