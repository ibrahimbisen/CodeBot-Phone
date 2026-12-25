/**
 * Words of the desktop app for the working and unread marks. The mobile catalog has no key for them:
 * packages/ are copies of the Mac app repository, so a key needs a change there. English only. Each text
 * is the same as in the desktop catalog (`packages/i18n/src/messages/en`).
 */

/** `sidebar.channel.workingPreview` */
export function workingPreview(preview: string): string {
  return `Working · ${preview}`;
}

/** `sidebar.state.unreadThreads` */
export const UNREAD_THREADS_LINE = "New replies in threads";

/** `chat.newMessages.count` */
export function newMessagesLabel(count: number): string {
  return count === 1 ? "1 new message" : `${count} new messages`;
}

/** `chat.newMessages.dismiss` */
export const DISMISS_NEW_MESSAGES = "Dismiss new message count";

/** `server.rail.newAnswers`, `server.rail.needsYou` and `server.rail.agentsWork` */
export function serverAttentionWords({
  unread,
  waiting,
  working,
}: {
  unread: number;
  waiting: number;
  working: boolean;
}): string {
  return [
    ...(unread ? [`${unread} new ${unread === 1 ? "answer" : "answers"}`] : []),
    ...(waiting ? [`${waiting} ${waiting === 1 ? "needs" : "need"} you`] : []),
    ...(!unread && !waiting && working ? ["agents work"] : []),
  ].join(", ");
}

/** `chat.activity.*`: the first seven are factual, the last three playful, as on the desktop. */
export const ACTIVITY_LABELS = [
  "Working on it…",
  "Thinking it through…",
  "Connecting the dots…",
  "Checking the details…",
  "Putting the answer together…",
  "Making sense of it…",
  "One step at a time…",
  "Tiny gears are turning…",
  "Consulting the inner council…",
  "Cooking up something useful…",
] as const;

const FACTUAL_LABELS = 7;

/**
 * The label of one turn. The desktop picks one by chance (70 % factual). Here the turn id picks it, so
 * the label stays the same when the chat opens again.
 */
export function activityLabel(turnKey: string): string {
  let hash = 2_166_136_261;
  for (let index = 0; index < turnKey.length; index += 1) {
    hash ^= turnKey.charCodeAt(index);
    hash = Math.imul(hash, 16_777_619) >>> 0;
  }
  const factual = hash % 10 < 7;
  const pool = factual ? ACTIVITY_LABELS.slice(0, FACTUAL_LABELS) : ACTIVITY_LABELS.slice(FACTUAL_LABELS);
  return pool[(hash >>> 8) % pool.length] ?? ACTIVITY_LABELS[0];
}

/** The time that the desktop shows after 5 seconds of work: "12s", "3m 5s". */
export function elapsedLabel(milliseconds: number): string | null {
  if (milliseconds < 5_000) return null;
  const total = Math.floor(milliseconds / 1_000);
  return total < 60 ? `${total}s` : `${Math.floor(total / 60)}m ${total % 60}s`;
}
