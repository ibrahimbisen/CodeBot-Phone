import type { SentChatInvitation, ServerInvitationRole } from "@codebot/contracts/chat-invitations";
import { runTeamEffect } from "@codebot/team-client";
import { Typography } from "heroui-native";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { AccessibilityInfo } from "react-native";
import { useMobileSession } from "@/features/auth/context/mobile-session-context";
import { PeopleInvitePicker } from "@/features/invitations/components/people-invite-picker";
import { SentInvitationRows } from "@/features/invitations/components/sent-invitation-rows";
import { usePeopleDirectory } from "@/features/invitations/components/use-people-directory";
import { type InviteRow, mergeInvitablePeople } from "@/features/invitations/model/invitable-people";
import { serverInviteStateView } from "@/features/invitations/model/invite-time";
import {
  createServerPeople,
  isOpenServerInvitation,
  shownServerInvitations,
} from "@/features/invitations/model/server-people";
import { SERVER_ROLE_KEYS } from "@/features/servers/model/server-role";
import { SettingsRow, SettingsSection } from "@/features/settings/components/settings-content";
import { useMobileWorkspaceActions } from "@/features/workspace/context/mobile-workspace-context";
import { haptics } from "@/shared/lib/haptics";
import { currentText, useText } from "@/shared/lib/text";

const NO_MEMBERS: readonly never[] = [];

export function useServerPeople(hostId: string, devicePublicKey: string, allowed: boolean, onChanged: () => void) {
  const { invitationService, teamDirectory } = useMobileWorkspaceActions();
  const people = useMemo(
    () =>
      createServerPeople({
        host: { hostId, devicePublicKey },
        service: invitationService,
        revoke: (inviteId) => runTeamEffect(teamDirectory.revokeInvite(inviteId)),
      }),
    [invitationService, teamDirectory, hostId, devicePublicKey],
  );
  const snapshot = useSyncExternalStore(people.subscribe, people.snapshot);
  useEffect(() => {
    if (allowed) void people.load();
  }, [people, allowed]);
  return { people, snapshot, onChanged };
}

function rowOf(entry: SentChatInvitation): InviteRow {
  return {
    key: `sent:${entry.inviteId}`,
    kind: entry.userId ? "person" : "typed",
    memberId: null,
    userId: entry.userId,
    email: entry.email.toLowerCase(),
    name: entry.name ?? entry.email,
    avatarUrl: null,
    group: entry.userId ? "known" : "typed",
    unconfirmed: false,
  };
}

/** Invites a person by name to the whole server: the person gets the invitation in the app. */
export function ServerAppInvite({
  people,
  snapshot,
  onChanged,
  memberEmails,
  role,
  disabled,
}: ReturnType<typeof useServerPeople> & {
  memberEmails: ReadonlySet<string>;
  role: ServerInvitationRole;
  disabled: boolean;
}) {
  const { t, format } = useText();
  const { session } = useMobileSession();
  const directory = usePeopleDirectory(snapshot.supported === true);
  const [busy, setBusy] = useState(false);
  const now = Date.now();
  const invitable = mergeInvitablePeople({
    directory: directory.people,
    known: [],
    earlier: snapshot.list
      .filter((entry) => isOpenServerInvitation(entry, now))
      .map((entry) => ({ email: entry.email, name: entry.name, avatarUrl: null })),
    ownEmail: session?.user.email ?? null,
    taken: memberEmails,
  });
  async function invite(row: InviteRow, asRole: ServerInvitationRole): Promise<void> {
    setBusy(true);
    const done = await people.invite(row, asRole);
    setBusy(false);
    void haptics.notification(done ? "success" : "error");
    if (!done) return;
    AccessibilityInfo.announceForAccessibility(currentText().t("chat-invitations.add.invitedName", { name: row.name }));
    onChanged();
  }
  async function cancel(work: Promise<boolean>): Promise<void> {
    setBusy(true);
    const done = await work;
    setBusy(false);
    void haptics.notification(done ? "success" : "error");
    if (done) onChanged();
  }
  return (
    <>
      <PeopleInvitePicker
        members={NO_MEMBERS}
        people={invitable}
        taken={memberEmails}
        loading={directory.loading || (snapshot.supported === undefined && !snapshot.error)}
        loadError={directory.error}
        onRetry={directory.retry}
        alreadyInText={t("chat-invitations.server.alreadyIn")}
        disabled={disabled}
        stateOf={people.stateOf}
        onInvite={(row) => void invite(row, role)}
        onUndo={(row) => void cancel(people.undo(row))}
      />
      {snapshot.error ? (
        <SettingsSection
          footer={
            <Typography.Paragraph accessibilityRole="alert" type="body-xs" className="text-danger-text">
              {snapshot.error}
            </Typography.Paragraph>
          }
        >
          <SettingsRow disclosure={false} disabled={busy} onPress={() => void people.load()}>
            <Typography.Paragraph className="text-accent">{t("common.tryAgain")}</Typography.Paragraph>
          </SettingsRow>
        </SettingsSection>
      ) : null}
      <SentInvitationRows
        title={t("chat-invitations.server.sentTitle")}
        disabled={busy}
        againLabel={t("chat-invitations.server.again")}
        entries={shownServerInvitations(snapshot.list, memberEmails).map((entry) => {
          const view = serverInviteStateView(entry, now, t, format);
          const held = snapshot.rows[`sent:${entry.inviteId}`];
          return {
            inviteId: entry.inviteId,
            userId: entry.userId,
            name: entry.name ?? entry.email,
            text:
              held?.error ??
              `${view.text} · ${t("chat-invitations.server.role", { role: t(SERVER_ROLE_KEYS[entry.role ?? "member"]) })}`,
            link: view.open ? (snapshot.links[entry.inviteId] ?? null) : null,
            again: view.again && !disabled,
            cancel: view.open,
          };
        })}
        onAgain={(inviteId) => {
          const entry = snapshot.list.find((item) => item.inviteId === inviteId);
          if (entry) void invite(rowOf(entry), entry.role ?? role);
        }}
        onCancel={(inviteId) => void cancel(people.cancel(inviteId))}
      />
    </>
  );
}
