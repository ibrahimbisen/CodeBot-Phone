import type {
  ChatInvitationState,
  SentChatInvitation,
  ServerInvitationRole,
} from "@codebot/contracts/chat-invitations";
import type { InvitationService, InvitingHost } from "../api/invitation-service";
import type { InviteRow } from "./invitable-people";
import { inviteFailureText } from "./invite-failure";
import { createObservable, without } from "./observable";

const OPEN_STATES: readonly ChatInvitationState[] = ["sent", "delivered", "seen"];

export interface InviteRowState {
  phase: "idle" | "sending" | "invited" | "added";
  link: string | null;
  error: string | null;
}

const IDLE: InviteRowState = { phase: "idle", link: null, error: null };

export interface ServerPeopleSnapshot {
  /** `undefined`: not known yet. `false`: the service or the server is too old, so only the link works. */
  supported: boolean | undefined;
  list: readonly SentChatInvitation[];
  rows: Readonly<Record<string, InviteRowState & { inviteId: string | null }>>;
  links: Readonly<Record<string, string>>;
  error: string | null;
}

export function isOpenServerInvitation(entry: SentChatInvitation, now: number): boolean {
  return OPEN_STATES.includes(entry.state) && entry.expiresAt > now;
}

export function createServerPeople(env: {
  host: InvitingHost;
  service: Pick<InvitationService, "serverInvitations" | "inviteToServer">;
  revoke: (inviteId: string) => Promise<void>;
  now?: () => number;
}) {
  const now = env.now ?? Date.now;
  const store = createObservable<ServerPeopleSnapshot>({
    supported: undefined,
    list: [],
    rows: {},
    links: {},
    error: null,
  });
  let reading = 0;

  async function load(): Promise<void> {
    const mine = ++reading;
    try {
      const list = await env.service.serverInvitations(env.host.hostId);
      if (mine === reading) store.set({ supported: list !== null, list: list ?? [], error: null });
    } catch (error) {
      if (mine === reading) store.set({ error: inviteFailureText(error, "", "server") });
    }
  }

  function openFor(row: InviteRow): SentChatInvitation | undefined {
    return store
      .snapshot()
      .list.find(
        (entry) =>
          isOpenServerInvitation(entry, now()) &&
          ((row.userId !== null && entry.userId === row.userId) || entry.email.toLowerCase() === row.email),
      );
  }

  function stateOf(row: InviteRow): InviteRowState {
    const { rows, links } = store.snapshot();
    const held = rows[row.key];
    if (held) return held;
    const open = openFor(row);
    return open ? { phase: "invited", link: links[open.inviteId] ?? null, error: null } : IDLE;
  }

  function setRow(key: string, row: InviteRowState, inviteId: string | null = null): void {
    store.set({ rows: { ...store.snapshot().rows, [key]: { ...row, inviteId } } });
  }

  async function invite(row: InviteRow, role: ServerInvitationRole): Promise<boolean> {
    if (stateOf(row).phase !== "idle") return false;
    setRow(row.key, { phase: "sending", link: null, error: null });
    try {
      const sent = await env.service.inviteToServer(
        env.host,
        role,
        row.userId ? { userId: row.userId } : { email: row.email ?? "" },
      );
      if (sent.inviteUrl) store.set({ links: { ...store.snapshot().links, [sent.inviteId]: sent.inviteUrl } });
      setRow(row.key, { phase: "invited", link: sent.inviteUrl, error: null }, sent.inviteId);
      await load();
      return true;
    } catch (error) {
      setRow(row.key, { ...IDLE, error: inviteFailureText(error, row.name, "server") });
      return false;
    }
  }

  async function cancel(inviteId: string): Promise<boolean> {
    try {
      await env.revoke(inviteId);
    } catch (error) {
      store.set({ error: inviteFailureText(error, "", "server") });
      return false;
    }
    const { rows, list } = store.snapshot();
    store.set({
      error: null,
      rows: Object.fromEntries(Object.entries(rows).filter(([, row]) => row.inviteId !== inviteId)),
      list: list.filter((entry) => entry.inviteId !== inviteId),
    });
    await load();
    return true;
  }

  async function undo(row: InviteRow): Promise<boolean> {
    const held = store.snapshot().rows[row.key];
    const inviteId = held?.inviteId ?? openFor(row)?.inviteId;
    if (!inviteId || held?.phase === "sending") return false;
    setRow(row.key, { phase: "sending", link: null, error: null }, inviteId);
    const done = await cancel(inviteId);
    if (!done) store.set({ rows: without(store.snapshot().rows, row.key) });
    return done;
  }

  return { snapshot: store.snapshot, subscribe: store.subscribe, load, stateOf, invite, cancel, undo };
}

/** A person who joined and then left the server again is not in the list. */
export function shownServerInvitations(
  list: readonly SentChatInvitation[],
  memberEmails: ReadonlySet<string>,
): SentChatInvitation[] {
  return list.filter((entry) => entry.state !== "joined" || memberEmails.has(entry.email.toLowerCase()));
}
