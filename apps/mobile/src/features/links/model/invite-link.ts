import {
  createInviteUrl,
  type InviteLinkPayload,
  parsePastedInvite,
  selfHostedApiOrigin,
  toCodeBotInviteUrl,
} from "@codebot/contracts/invite-links";

const SERVICE_PATTERN = /(https:\/\/[^\s/?#]+)\/join#|[?&](?:amp;)?api=([^&\s]+)/gu;
const READ_LIMIT = 4_000;

export type InviteRead = { kind: "invite"; url: string } | { kind: "otherService" } | { kind: "invalid" };

function parseFor(text: string, apiUrl: string | undefined): InviteLinkPayload | null {
  try {
    return parsePastedInvite(text, { selfHostedApiOrigin: selfHostedApiOrigin(apiUrl) });
  } catch {
    return null;
  }
}

/** The account services that the links in a text name. */
function namedServices(text: string): string[] {
  return [...text.matchAll(SERVICE_PATTERN)].flatMap(([, origin, api]) => {
    try {
      return [origin ?? decodeURIComponent(api ?? "")];
    } catch {
      return [];
    }
  });
}

function firstInvite(text: string): InviteLinkPayload | null {
  for (const service of namedServices(text)) {
    const payload = parseFor(text, service);
    if (payload) return payload;
  }
  return null;
}

/**
 * Reads an invitation link in a text and gives it in the app form. Without an account (signed out) a link of any
 * account service is an invitation: the service is checked after the sign-in.
 */
export function readInvite(text: string, accountApiUrl: string | undefined): InviteRead {
  const input = text.slice(0, READ_LIMIT);
  const own = accountApiUrl ? parseFor(input, accountApiUrl) : null;
  const payload = own ?? firstInvite(input);
  if (!payload) return { kind: "invalid" };
  if (accountApiUrl && new URL(accountApiUrl).origin !== new URL(payload.apiUrl).origin)
    return { kind: "otherService" };
  const options = { selfHostedApiOrigin: selfHostedApiOrigin(payload.apiUrl) };
  return { kind: "invite", url: toCodeBotInviteUrl(createInviteUrl(payload, options), options) };
}

/** The form of a link to send to a person. Computers with an older app still give `codebot://`, which few apps open. */
export function shareableInviteUrl(inviteUrl: string): string {
  const payload = firstInvite(inviteUrl);
  return payload ? createInviteUrl(payload, { selfHostedApiOrigin: selfHostedApiOrigin(payload.apiUrl) }) : inviteUrl;
}
