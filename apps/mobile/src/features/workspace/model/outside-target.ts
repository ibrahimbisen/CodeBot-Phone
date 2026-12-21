export interface OutsideTarget {
  agentId: string;
  serverId: string | null;
  threadId: string | null;
  /** A push of a message of a person: "channel" opens the group chat `agentId`, "direct" opens the server. */
  people?: "channel" | "direct";
}

/** The kinds of the push of a message of a person (desktop `CHAT_PUSH_KIND`, `DIRECT_PUSH_KIND`). */
export const PEOPLE_PUSH_KINDS = { "chat-message": "channel", "direct-message": "direct" } as const;

export function peoplePushTarget(kind: unknown): OutsideTarget["people"] {
  return typeof kind === "string" && Object.hasOwn(PEOPLE_PUSH_KINDS, kind)
    ? PEOPLE_PUSH_KINDS[kind as keyof typeof PEOPLE_PUSH_KINDS]
    : undefined;
}

export interface SideThreadDestination {
  type: "thread";
  serverId: string;
  agentId: string;
  taskId: string;
}

export type OutsideDestination =
  | { type: "chat"; agentId: string }
  | { type: "channel"; serverId: string; channelId: string }
  | SideThreadDestination;

interface ChannelThreads {
  id: string;
  archived?: boolean | undefined;
  threads?: readonly { threadId: string }[] | undefined;
  members?: readonly unknown[] | undefined;
  people?: readonly { memberId: string }[] | undefined;
  talk?: string | undefined;
}

const DIRECT_AGENT_PREFIX = "direct:";

export function directSender(agentId: string): string | null {
  const sender = agentId.startsWith(DIRECT_AGENT_PREFIX) ? agentId.slice(DIRECT_AGENT_PREFIX.length) : "";
  return sender || null;
}

export function personChat(channels: readonly ChannelThreads[], senderId: string, owner: boolean): string | null {
  const plain = channels.filter(
    (channel) =>
      !channel.archived && channel.talk === "people" && !channel.members?.length && (channel.people?.length ?? 0) > 0,
  );
  const withSender = plain.find(
    (channel) =>
      (channel.people?.length ?? 0) <= 2 && channel.people?.some((person) => person.memberId === senderId) === true,
  );
  if (withSender) return withSender.id;
  if (owner) return null;
  const withOwner = plain.filter((channel) => channel.people?.length === 1);
  return withOwner.length === 1 ? (withOwner[0]?.id ?? null) : null;
}

interface SideThread {
  id: string;
  threadId: string;
}

export interface OutsideTargetSources {
  channels(serverId: string): Promise<readonly ChannelThreads[]>;
  knownThreads(serverId: string, agentId: string): readonly SideThread[] | undefined;
  loadThreads(serverId: string, agentId: string): Promise<readonly SideThread[]>;
}

export async function outsideDestination(
  target: OutsideTarget,
  sources: Pick<OutsideTargetSources, "channels" | "knownThreads">,
): Promise<OutsideDestination> {
  const { agentId, serverId, threadId } = target;
  const chat: OutsideDestination = { type: "chat", agentId };
  if (!serverId || !threadId) return chat;
  const known = knownSideThread(target, sources);
  if (known) return known;
  const channel = (await sources.channels(serverId)).find(
    (item) => !item.archived && item.threads?.some((thread) => thread.threadId === threadId),
  );
  if (channel) return { type: "channel", serverId, channelId: channel.id };
  return knownSideThread(target, sources) ?? chat;
}

export async function sideThreadDestination(
  target: OutsideTarget,
  sources: Pick<OutsideTargetSources, "loadThreads">,
  timeoutMs: number,
): Promise<SideThreadDestination | null> {
  const { agentId, serverId, threadId } = target;
  if (!serverId || !threadId) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), timeoutMs);
  });
  try {
    const threads = await Promise.race([sources.loadThreads(serverId, agentId).catch(() => null), late]);
    const thread = threads?.find((item) => item.threadId === threadId);
    return thread ? { type: "thread", serverId, agentId, taskId: thread.id } : null;
  } finally {
    clearTimeout(timer);
  }
}

export function knownSideThread(
  target: OutsideTarget,
  sources: Pick<OutsideTargetSources, "knownThreads">,
): SideThreadDestination | null {
  const { agentId, serverId, threadId } = target;
  if (!serverId || !threadId) return null;
  const thread = sources.knownThreads(serverId, agentId)?.find((item) => item.threadId === threadId);
  return thread ? { type: "thread", serverId, agentId, taskId: thread.id } : null;
}
