/**
 * The running subagents of an agent in the Live Activity. `reported` is the count of the last event: `undefined` when
 * the event has no subagents for the agent, `null` when it has some without a number. A host and a phone that do not
 * speak the same event then still agree through `host`, the fresh answer of `/v1/live-activity/computer`.
 */
export function runningSubagents(reported: number | null | undefined, host: number | undefined): number {
  if (typeof reported === "number") return reported;
  return host ?? (reported === null ? 1 : 0);
}

const STEP_MS = 5 * 60 * 1000;

/**
 * When the activity of the open app is out of date: in 10 to 15 minutes. An app that iOS stops cannot say so itself.
 * The steps of 5 minutes keep an unchanged activity the same between them.
 */
export function openAppStaleDate(now: number): Date {
  return new Date((Math.ceil(now / STEP_MS) + 2) * STEP_MS);
}
