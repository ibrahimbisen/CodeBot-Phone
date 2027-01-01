import {
  createCodeBotInviteUrl,
  createInviteUrl,
  type InviteLinkPayload,
  parseInviteUrl,
  selfHostedApiOrigin,
} from "@codebot/contracts/invite-links";

const WEB_INVITE_FIELDS = ["fingerprint", "invite", "server"] as const;
const LINK_PATTERN = /(?:https|codebot):\/\/[^\s<>"'`]+/giu;
const TRAILING_PUNCTUATION = /[.,;:!?)\]}]+$/u;
const READ_LIMIT = 4_000;

export type InviteRead = { kind: "invite"; url: string } | { kind: "otherService" } | { kind: "invalid" };

function linkOptions(apiUrl: string) {
  return { selfHostedApiOrigin: selfHostedApiOrigin(apiUrl) };
}

function webInvitePayload(url: URL): InviteLinkPayload | null {
  if (url.protocol !== "https:" || url.pathname !== "/join" || url.hash.length < 2) return null;
  if (url.username !== "" || url.password !== "" || url.search !== "") return null;
  const fields = new URLSearchParams(url.hash.slice(1));
  const keys = [...fields.keys()].sort();
  if (keys.length !== WEB_INVITE_FIELDS.length || WEB_INVITE_FIELDS.some((field, index) => keys[index] !== field))
    return null;
  return {
    apiUrl: url.origin,
    serverId: fields.get("server") ?? "",
    fingerprint: fields.get("fingerprint") ?? "",
    token: fields.get("invite") ?? "",
  };
}

function invitePayload(value: string): InviteLinkPayload | null {
  try {
    const url = new URL(value);
    const web = webInvitePayload(url);
    if (web) {
      createCodeBotInviteUrl(web, linkOptions(web.apiUrl));
      return web;
    }
    return parseInviteUrl(value, linkOptions(url.searchParams.get("api") ?? ""));
  } catch {
    return null;
  }
}

/**
 * Reads the first invitation link in a text, in each form that CodeBot makes, and gives it in the form that the
 * account client accepts. Without an account (signed out) a link of any account service is an invitation: the
 * service is checked after the sign-in.
 */
export function readInvite(text: string, accountApiUrl: string | undefined): InviteRead {
  let other = false;
  for (const match of text.slice(0, READ_LIMIT).replaceAll("&amp;", "&").match(LINK_PATTERN) ?? []) {
    const payload = invitePayload(match) ?? invitePayload(match.replace(TRAILING_PUNCTUATION, ""));
    if (!payload) continue;
    if (accountApiUrl && new URL(accountApiUrl).origin !== new URL(payload.apiUrl).origin) {
      other = true;
      continue;
    }
    return { kind: "invite", url: createCodeBotInviteUrl(payload, linkOptions(payload.apiUrl)) };
  }
  return { kind: other ? "otherService" : "invalid" };
}

/**
 * The form of an invitation link to send to a person. A `codebot://` address is not a link in most message apps, so
 * a self-hosted service gets the web address of its join page, as the computer app makes it. The secret stays after
 * the `#`, so it does not go to the server when the page opens.
 */
export function shareableInviteUrl(inviteUrl: string): string {
  const payload = invitePayload(inviteUrl);
  if (!payload) return inviteUrl;
  const options = linkOptions(payload.apiUrl);
  if (!options.selfHostedApiOrigin) return createInviteUrl(payload, options);
  const fields = new URLSearchParams({
    server: payload.serverId,
    fingerprint: payload.fingerprint,
    invite: payload.token,
  });
  return `${options.selfHostedApiOrigin}/join#${fields}`;
}
