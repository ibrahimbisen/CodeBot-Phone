import { decodeChannelInvitations } from "@codebot/contracts/chat-invitations";
import { decodeChannelGuests, decodeTeamPeople } from "@codebot/contracts/ipc";
import { CHAT_GUESTS_CAPABILITY, CHAT_GUESTS_ROUTES } from "@codebot/contracts/team-protocol/chat-guests-v1";
import {
  CHAT_INVITATIONS_CAPABILITY,
  CHAT_INVITATIONS_ROUTES,
} from "@codebot/contracts/team-protocol/chat-invitations-v1";
import { GROUP_CHAT_ROUTES } from "@codebot/contracts/team-protocol/group-chat-v1";
import type { TeamProtocolV2Json } from "@codebot/contracts/team-protocol/v2";
import type { ChatPeoplePort } from "../model/chat-people";

/** The calls to the computer of a chat, only those that its version has. */
export function chatPeoplePort(env: {
  channelId: string;
  request: <T>(path: string, decode: (value: unknown) => T, body: TeamProtocolV2Json) => Promise<T>;
  supports: (capability: string) => boolean;
  revision: () => number;
}): ChatPeoplePort {
  return {
    people: () => env.request(GROUP_CHAT_ROUTES.people, decodeTeamPeople, {}).then(({ people }) => people),
    setPeople: (people) =>
      env.request(GROUP_CHAT_ROUTES.setPeople, () => undefined, {
        channelId: env.channelId,
        revision: env.revision(),
        people: people.map((person) => ({ ...person })),
      }),
    ...(env.supports(CHAT_INVITATIONS_CAPABILITY)
      ? { invitations: (input) => env.request(CHAT_INVITATIONS_ROUTES.channel, decodeChannelInvitations, { ...input }) }
      : {}),
    ...(env.supports(CHAT_GUESTS_CAPABILITY)
      ? { guests: (input) => env.request(CHAT_GUESTS_ROUTES.channel, decodeChannelGuests, { ...input }) }
      : {}),
  };
}
