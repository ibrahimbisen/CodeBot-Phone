/** A person who has only chats of other people sees those chats, not the steps for a first server. */
export function onlyInvited(servers: readonly unknown[], invitedServers: readonly unknown[]): boolean {
  return servers.length === 0 && invitedServers.length > 0;
}
