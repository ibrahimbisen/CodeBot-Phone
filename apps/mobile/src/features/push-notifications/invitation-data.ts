const INVITATION_KINDS: readonly unknown[] = ["chat-invitation", "server-invitation"];

export function isInvitationData(data: Record<string, unknown> | null | undefined): boolean {
  return INVITATION_KINDS.includes(data?.kind);
}
