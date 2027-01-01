import {
  decodeChatInvitationsConfig,
  decodePeopleDirectory,
  decodeSentChatInvitations,
  EMPTY_PEOPLE_DIRECTORY,
  type PeopleDirectory,
  type SentChatInvitation,
  type ServerInvitationRole,
} from "@codebot/contracts/chat-invitations";
import { createInviteUrl, selfHostedApiOrigin } from "@codebot/contracts/invite-links";
import { isDynamicRecord, isString } from "@codebot/contracts/runtime-values";
import { sourceText } from "@codebot/i18n/source";
import { RemoteDirectoryError, remoteHostFingerprint, type TeamClientFetch } from "@codebot/team-client";

const REQUEST_TIMEOUT_MS = 15_000;

const SERVICE_ERROR_TEXT: ReadonlyMap<string, string> = new Map([
  ["member_limit_reached", sourceText("error.remote.memberLimitReached")],
  ["license_users_full", sourceText("error.remote.licenseUsersFull")],
  ["host_not_found", sourceText("error.remote.hostNotRegistered")],
  ["membership_not_found", sourceText("error.remote.membershipEnded")],
  ["person_not_found", sourceText("error.chat.invitePersonUnknown")],
  ["invite_self", sourceText("error.chat.guestSelf")],
]);

export interface InvitingHost {
  hostId: string;
  devicePublicKey: string;
}

export type InvitedPerson = { userId: string } | { email: string };

export interface ServerInvitationSent {
  inviteId: string;
  inviteUrl: string | null;
}

export interface InvitationService {
  directory(): Promise<PeopleDirectory>;
  /** `null`: this account service or this server is too old, so only the link works. */
  serverInvitations(hostId: string): Promise<SentChatInvitation[] | null>;
  inviteToServer(host: InvitingHost, role: ServerInvitationRole, person: InvitedPerson): Promise<ServerInvitationSent>;
}

function serviceError(status: number, value: unknown): RemoteDirectoryError {
  const body = isDynamicRecord(value) && isDynamicRecord(value.error) ? value.error : {};
  const code = isString(body.code) && /^[a-z][a-z0-9_]{0,39}$/u.test(body.code) ? body.code : null;
  const message =
    (code && SERVICE_ERROR_TEXT.get(code)) ??
    (isString(body.message) && body.message ? body.message : sourceText("error.remote.serviceRequestFailed"));
  return new RemoteDirectoryError(status, message, code);
}

function hasStatus(error: unknown, ...statuses: number[]): boolean {
  return error instanceof RemoteDirectoryError && statuses.includes(error.status);
}

/** The calls of the account service for inviting a person by name. The shared directory client does not have them. */
export function createInvitationService(options: {
  apiUrl: string;
  token: string;
  fetch: TeamClientFetch;
}): InvitationService {
  async function request(path: string, body?: object): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      let response: Response;
      try {
        response = await options.fetch(new URL(path, options.apiUrl), {
          method: body ? "POST" : "GET",
          headers: {
            Authorization: `Bearer ${options.token}`,
            ...(body ? { "Content-Type": "application/json" } : {}),
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
          signal: controller.signal,
        });
      } catch {
        throw new Error(
          sourceText(controller.signal.aborted ? "error.remote.directoryTimeout" : "error.remote.directoryUnreachable"),
        );
      }
      const value: unknown = await response.json().catch(() => null);
      if (!response.ok) throw serviceError(response.status, value);
      return value;
    } finally {
      clearTimeout(timer);
    }
  }

  const invitationsPath = (hostId: string) => `/v2/remote/hosts/${encodeURIComponent(hostId)}/server-invitations`;

  return {
    async directory() {
      try {
        return decodePeopleDirectory(await request("/v2/people"));
      } catch (error) {
        if (hasStatus(error, 404)) return EMPTY_PEOPLE_DIRECTORY;
        throw error;
      }
    },
    async serverInvitations(hostId) {
      try {
        const config = decodeChatInvitationsConfig(await request("/v2/chat-invitations/config"));
        if (!config.serverInvitations) return null;
        return decodeSentChatInvitations(await request(invitationsPath(hostId)));
      } catch (error) {
        if (hasStatus(error, 403, 404)) return null;
        throw error;
      }
    },
    async inviteToServer(host, role, person) {
      const answer = await request(invitationsPath(host.hostId), { role, ...person });
      if (!isDynamicRecord(answer) || !isString(answer.inviteId) || !isString(answer.token))
        throw new Error(sourceText("error.remote.serviceRequestFailed"));
      const [sent] = decodeSentChatInvitations({ invitations: [answer.invitation] });
      if (sent?.delivery === "app") return { inviteId: answer.inviteId, inviteUrl: null };
      const inviteUrl = createInviteUrl(
        {
          apiUrl: new URL(options.apiUrl).origin,
          serverId: host.hostId,
          fingerprint: remoteHostFingerprint(host.devicePublicKey),
          token: answer.token,
        },
        { selfHostedApiOrigin: selfHostedApiOrigin(options.apiUrl) },
      );
      return { inviteId: answer.inviteId, inviteUrl };
    },
  };
}
