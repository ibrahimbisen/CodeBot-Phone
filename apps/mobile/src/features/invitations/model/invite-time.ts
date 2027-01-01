import type { SentChatInvitation } from "@codebot/contracts/chat-invitations";
import type { AppFormat, MobileTranslate } from "@codebot/i18n/mobile";
import type { ChatInviteEntry } from "./chat-people";

const MINUTE = 60_000;
const NOT_DELIVERED_AFTER = 10 * MINUTE;

// Hermes has no Intl.RelativeTimeFormat, so an earlier day is a date, not "yesterday" as on the computer.
function whenPhrase(at: number, now: number, t: MobileTranslate, format: AppFormat): string {
  if (new Date(at).toDateString() === new Date(now).toDateString())
    return t("chat-invitations.people.todayAt", { time: format.date(at, { hour: "numeric", minute: "2-digit" }) });
  return format.date(at, { day: "numeric", month: "short", year: "numeric" });
}

export interface InviteStateView {
  text: string;
  /** The person can still answer, so the invitation can be cancelled. */
  open: boolean;
  again: boolean;
  /** The person does not get it in the app for sure, so the link helps. */
  link: boolean;
}

/** The line for one invitation to the whole server, with the words of the computer app. */
export function serverInviteStateView(
  entry: SentChatInvitation,
  now: number,
  t: MobileTranslate,
  format: AppFormat,
): InviteStateView {
  const time = (at: number) => whenPhrase(at, now, t, format);
  if (entry.state === "joined")
    return {
      text: t("chat-invitations.server.accepted", { time: time(entry.stateAt) }),
      open: false,
      again: false,
      link: false,
    };
  if (entry.state === "declined")
    return {
      text: t("chat-invitations.server.declined", { time: time(entry.stateAt) }),
      open: false,
      again: true,
      link: false,
    };
  if (entry.state === "expired" || entry.expiresAt <= now)
    return { text: t("chat-invitations.server.expired"), open: false, again: true, link: false };
  if (entry.state === "seen")
    return {
      text: t("chat-invitations.server.seen", { time: time(entry.stateAt) }),
      open: true,
      again: false,
      link: false,
    };
  if (entry.delivery === "link")
    return { text: t("chat-invitations.server.sendLink"), open: true, again: false, link: true };
  return {
    text: t("chat-invitations.server.invited", { time: time(entry.createdAt) }),
    open: true,
    again: false,
    link: false,
  };
}

/** The line for one invitation to a chat, with the words of the computer app. */
export function chatInviteStateView(
  entry: ChatInviteEntry,
  now: number,
  t: MobileTranslate,
  format: AppFormat,
): InviteStateView {
  const time = () => whenPhrase(entry.stateAt, now, t, format);
  if (entry.state === "expired")
    return { text: t("chat-invitations.people.expired"), open: false, again: true, link: false };
  if (entry.state === "joined")
    return { text: t("chat-invitations.people.comesIn"), open: false, again: false, link: false };
  if (entry.state === "declined")
    return { text: t("chat-invitations.people.declined", { time: time() }), open: false, again: true, link: false };
  if (entry.state === "seen")
    return { text: t("chat-invitations.people.seen", { time: time() }), open: true, again: false, link: false };
  if (entry.delivery === "link")
    return { text: t("chat-invitations.people.sendLink"), open: true, again: false, link: true };
  if (entry.delivery === "email")
    return { text: t("chat-invitations.people.emailSent", { time: time() }), open: true, again: false, link: true };
  if (entry.state === "sent" && now - entry.stateAt > NOT_DELIVERED_AFTER)
    return { text: t("chat-invitations.people.notDelivered"), open: true, again: false, link: true };
  return {
    text:
      now - entry.stateAt < MINUTE
        ? t("chat-invitations.people.invitedNow")
        : t("chat-invitations.people.invitedAt", { time: time() }),
    open: true,
    again: false,
    link: false,
  };
}
