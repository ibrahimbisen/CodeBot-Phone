import { errorHasCode } from "../../invitations/model/invitations-store";
import { readInvite } from "./invite-link";

const KEY = "codebot.mobile.kept-invitation.v1";
const KEPT_MS = 7 * 24 * 60 * 60 * 1_000;

const FINAL_REFUSALS = [
  "invite_invalid",
  "invite_already_used",
  "invite_email_mismatch",
  "already_joined",
  "owner_membership_protected",
] as const;

export interface KeptInvitationStorage {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

/** A new try with the same link gives the same answer. */
export function isFinalRefusal(error: unknown): boolean {
  return FINAL_REFUSALS.some((code) => errorHasCode(error, code));
}

function decode(raw: string, now: number): string | null {
  try {
    const { url, keptAt } = JSON.parse(raw);
    if (typeof url !== "string" || typeof keptAt !== "number") return null;
    const age = now - keptAt;
    return age >= 0 && age < KEPT_MS && readInvite(url, undefined).kind === "invite" ? url : null;
  } catch {
    return null;
  }
}

/** The invitation link that a signed-out person opened. It stays when the phone closes the app during the sign-in. */
export function createKeptInvitation(storage: KeptInvitationStorage, now: () => number = Date.now) {
  let current: string | null = null;
  let changed = false;
  return {
    async keep(url: string): Promise<void> {
      if (current === url) return;
      current = url;
      changed = true;
      await storage.setItemAsync(KEY, JSON.stringify({ url, keptAt: now() })).catch(() => undefined);
    },
    /** With a link, only that link. Without one, each link. */
    async forget(url?: string): Promise<void> {
      if (url !== undefined && current !== url) return;
      current = null;
      changed = true;
      await storage.deleteItemAsync(KEY).catch(() => undefined);
    },
    /** The link of the last launch. A link that came in this launch is newer. */
    async restore(): Promise<string | null> {
      const raw = await storage.getItemAsync(KEY).catch(() => null);
      if (raw === null || changed) return null;
      current = decode(raw, now());
      if (current === null) await storage.deleteItemAsync(KEY).catch(() => undefined);
      return current;
    },
  };
}
