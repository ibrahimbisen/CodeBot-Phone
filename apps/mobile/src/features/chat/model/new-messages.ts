/** The agent messages that arrived after the newest message that you saw. */
export function newMessagesSince(
  messages: readonly { id: string; kind: string; author?: string }[],
  seenId: string | null,
): number {
  if (seenId === null) return 0;
  const seen = messages.findLastIndex((message) => message.id === seenId);
  if (seen < 0) return 0;
  return messages.slice(seen + 1).filter((message) => message.kind === "message" && message.author === "agent").length;
}
