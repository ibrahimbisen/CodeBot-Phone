import type {
  ChannelInvitation,
  ChannelInvitations,
  ChannelInvitationsInput,
  ChatInvitationDelivery,
  ChatInvitationState,
} from "@codebot/contracts/chat-invitations";
import type {
  ChannelGuests,
  ChannelGuestsInput,
  ChannelInvite,
  ChannelPerson,
  ChatGuest,
  TeamPerson,
} from "@codebot/contracts/ipc";
import type { InviteRow } from "./invitable-people";
import { inviteFailureText } from "./invite-failure";
import { createObservable, without } from "./observable";
import type { InviteRowState } from "./server-people";

const OPEN_STATES: readonly ChatInvitationState[] = ["sent", "delivered", "seen"];
const IDLE: InviteRowState = { phase: "idle", link: null, error: null };

export interface ChatInviteEntry {
  inviteId: string;
  email: string;
  name: string | null;
  userId: string | null;
  state: ChatInvitationState;
  stateAt: number;
  delivery: ChatInvitationDelivery;
  showEarlier: boolean;
}

/** The calls to the computer that has the chat. A call is absent when that computer is too old for it. */
export interface ChatPeoplePort {
  people(): Promise<TeamPerson[]>;
  setPeople(people: ChannelPerson[]): Promise<void>;
  invitations?: ((input: ChannelInvitationsInput) => Promise<ChannelInvitations>) | undefined;
  guests?: ((input: ChannelGuestsInput) => Promise<ChannelGuests>) | undefined;
}

export interface ChatPeopleSnapshot {
  loading: boolean;
  /** The members of the server, also those who are not in this chat. */
  team: readonly TeamPerson[];
  entries: readonly ChatInviteEntry[];
  guests: readonly ChatGuest[];
  links: Readonly<Record<string, string>>;
  /** False when the computer of the chat is too old to invite a person who is not on the server. */
  canInvite: boolean;
  canManage: boolean;
  rows: Readonly<Record<string, InviteRowState>>;
  error: string | null;
}

export function isOpenChatInvite(entry: ChatInviteEntry): boolean {
  return OPEN_STATES.includes(entry.state);
}

function fromOld(invite: ChannelInvite): ChatInviteEntry {
  return {
    inviteId: invite.inviteId,
    email: invite.email,
    name: null,
    userId: null,
    state: invite.expired ? "expired" : "sent",
    stateAt: 0,
    delivery: "link",
    showEarlier: invite.showEarlier,
  };
}

function fromNew(invite: ChannelInvitation): ChatInviteEntry {
  return {
    inviteId: invite.inviteId,
    email: invite.email,
    name: invite.name ?? null,
    userId: invite.userId ?? null,
    state: invite.expired ? "expired" : invite.state,
    stateAt: invite.stateAt,
    delivery: invite.delivery,
    showEarlier: invite.showEarlier,
  };
}

export function peopleAfterAdd(
  current: readonly ChannelPerson[],
  memberId: string,
  showEarlier: boolean,
): ChannelPerson[] {
  if (current.some((person) => person.memberId === memberId)) return current.map((person) => ({ ...person }));
  return [
    ...current.map((person) => ({ ...person })),
    { memberId, ...(showEarlier ? { since: "start" as const } : {}) },
  ];
}

export function createChatPeople(env: {
  channelId: string;
  port: ChatPeoplePort;
  current: () => readonly ChannelPerson[];
  refreshChat: () => Promise<void>;
}) {
  const { channelId, port } = env;
  const store = createObservable<ChatPeopleSnapshot>({
    loading: true,
    team: [],
    entries: [],
    guests: [],
    links: {},
    canInvite: false,
    canManage: true,
    rows: {},
    error: null,
  });
  let mode: "new" | "old" | null = port.invitations ? "new" : port.guests ? "old" : null;
  let changes: Promise<unknown> = Promise.resolve();

  function apply(answer: ChannelInvitations | ChannelGuests, entries: ChatInviteEntry[]): void {
    const links = { ...store.snapshot().links };
    for (const invite of answer.invites) if (invite.inviteUrl) links[invite.inviteId] = invite.inviteUrl;
    store.set({ entries, guests: answer.guests, links, canInvite: answer.canManage, canManage: answer.canManage });
  }

  async function callNew(input: ChannelInvitationsInput): Promise<ChannelInvitations> {
    if (!port.invitations) throw new Error();
    const answer = await port.invitations(input);
    apply(answer, answer.invites.map(fromNew));
    return answer;
  }

  async function callOld(input: ChannelGuestsInput): Promise<ChannelGuests> {
    if (!port.guests) throw new Error();
    const answer = await port.guests(input);
    // The old call does not know the person of an invitation, so it must not replace the list of the new call.
    apply(answer, mode === "new" ? [...store.snapshot().entries] : answer.invites.map(fromOld));
    return answer;
  }

  async function readInvites(): Promise<void> {
    if (mode === "new") {
      try {
        await callNew({ channelId, action: "list" });
        return;
      } catch (error) {
        if (!port.guests) throw error;
      }
      try {
        mode = "old";
        await callOld({ channelId, action: "list" });
        return;
      } catch (error) {
        mode = "new";
        throw error;
      }
    }
    if (mode === "old") await callOld({ channelId, action: "list" });
  }

  async function load(): Promise<void> {
    const [team, invites] = await Promise.allSettled([port.people(), readInvites()]);
    const failed = team.status === "rejected" ? team : invites.status === "rejected" ? invites : null;
    store.set({
      loading: false,
      ...(team.status === "fulfilled" ? { team: team.value } : {}),
      error: failed ? inviteFailureText(failed.reason, "", "chat") : null,
    });
  }

  function entryFor(row: InviteRow): ChatInviteEntry | undefined {
    return store
      .snapshot()
      .entries.find(
        (entry) =>
          isOpenChatInvite(entry) &&
          ((row.userId !== null && entry.userId === row.userId) || entry.email.toLowerCase() === row.email),
      );
  }

  function stateOf(row: InviteRow): InviteRowState {
    const { rows, links } = store.snapshot();
    const held = rows[row.key];
    if (held && held.phase !== "idle") return held;
    const entry = entryFor(row);
    if (!entry) return held ?? IDLE;
    return { phase: "invited", link: entry.delivery === "link" ? (links[entry.inviteId] ?? null) : null, error: null };
  }

  function setRow(key: string, row: InviteRowState | null): void {
    const { rows } = store.snapshot();
    store.set({ rows: row ? { ...rows, [key]: row } : without(rows, key) });
  }

  // Two changes of the people at the same time would overwrite each other, so they wait for each other.
  function change(next: (current: readonly ChannelPerson[]) => ChannelPerson[]): Promise<void> {
    const run = changes.then(async () => {
      await port.setPeople(next(env.current()));
      await env.refreshChat().catch(() => undefined);
    });
    changes = run.catch(() => undefined);
    return run;
  }

  async function send(row: InviteRow, showEarlier: boolean): Promise<boolean> {
    if (row.kind === "member") {
      const { memberId } = row;
      if (!memberId) return false;
      await change((current) => peopleAfterAdd(current, memberId, showEarlier));
      return true;
    }
    const email = row.email ?? "";
    const answer =
      mode === "new"
        ? await callNew(
            row.userId
              ? { channelId, action: "invite", userId: row.userId, showEarlier }
              : { channelId, action: "invite", email, showEarlier },
          )
        : await callOld({ channelId, action: "invite", email, showEarlier });
    if (answer.addedMemberId === undefined) return false;
    await env.refreshChat().catch(() => undefined);
    return true;
  }

  /** Adds a member of the server at once, or sends an invitation to any other person. */
  async function invite(row: InviteRow, showEarlier: boolean): Promise<"added" | "invited" | null> {
    if (stateOf(row).phase !== "idle") return null;
    setRow(row.key, { phase: "sending", link: null, error: null });
    try {
      const added = await send(row, showEarlier);
      setRow(row.key, added ? { phase: "added", link: null, error: null } : null);
      return added ? "added" : "invited";
    } catch (error) {
      setRow(row.key, { ...IDLE, error: inviteFailureText(error, row.name, "chat") });
      return null;
    }
  }

  async function cancel(inviteId: string): Promise<boolean> {
    try {
      if (mode === "new") await callNew({ channelId, action: "cancel", inviteId });
      else await callOld({ channelId, action: "cancel", inviteId });
      store.set({ error: null });
      return true;
    } catch (error) {
      store.set({ error: inviteFailureText(error, "", "chat") });
      return false;
    }
  }

  async function undo(row: InviteRow): Promise<boolean> {
    const entry = entryFor(row);
    if (!entry || store.snapshot().rows[row.key]?.phase === "sending") return false;
    setRow(row.key, { phase: "sending", link: null, error: null });
    const done = await cancel(entry.inviteId);
    setRow(row.key, null);
    return done;
  }

  /** Invites the person of a declined or expired invitation again. */
  async function inviteAgain(entry: ChatInviteEntry): Promise<boolean> {
    try {
      if (mode === "new")
        await callNew(
          entry.userId
            ? { channelId, action: "invite", userId: entry.userId, showEarlier: entry.showEarlier }
            : { channelId, action: "invite", email: entry.email, showEarlier: entry.showEarlier },
        );
      else await callOld({ channelId, action: "invite", email: entry.email, showEarlier: entry.showEarlier });
      store.set({ error: null });
      return true;
    } catch (error) {
      store.set({ error: inviteFailureText(error, entry.name ?? entry.email, "chat") });
      return false;
    }
  }

  async function remove(memberId: string): Promise<boolean> {
    const guest = store.snapshot().guests.some((person) => person.memberId === memberId);
    try {
      if (guest && port.guests) {
        await callOld({ channelId, action: "remove", memberId });
        await env.refreshChat().catch(() => undefined);
      } else
        await change((current) =>
          current.filter((person) => person.memberId !== memberId).map((person) => ({ ...person })),
        );
      const rows = Object.entries(store.snapshot().rows).filter(([, row]) => row.phase !== "added");
      store.set({ error: null, rows: Object.fromEntries(rows) });
      return true;
    } catch (error) {
      store.set({ error: inviteFailureText(error, "", "chat") });
      return false;
    }
  }

  return {
    snapshot: store.snapshot,
    subscribe: store.subscribe,
    load,
    stateOf,
    invite,
    undo,
    cancel,
    inviteAgain,
    remove,
  };
}
