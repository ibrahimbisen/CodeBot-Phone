import { sourceText } from "@codebot/i18n/source";
import { runTeamEffect } from "@codebot/team-client";
import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { Typography } from "heroui-native";
import { useState } from "react";
import { AccessibilityInfo } from "react-native";
import { useUniwind } from "uniwind";
import { useMobileSession, useQueryScope } from "@/features/auth/context/mobile-session-context";
import { useChatPeople } from "@/features/channels/components/use-chat-people";
import { PeopleInvitePicker } from "@/features/invitations/components/people-invite-picker";
import { usePeopleDirectory } from "@/features/invitations/components/use-people-directory";
import { isOpenChatInvite } from "@/features/invitations/model/chat-people";
import { type InviteRow, mergeInvitablePeople } from "@/features/invitations/model/invitable-people";
import {
  SettingsContent,
  SettingsNote,
  SettingsRow,
  SettingsSection,
} from "@/features/settings/components/settings-content";
import { SettingsSwitch } from "@/features/settings/components/settings-controls";
import { useMobileWorkspace } from "@/features/workspace/context/mobile-workspace-context";
import { queryKeys } from "@/features/workspace/model/query-keys";
import { haptics } from "@/shared/lib/haptics";
import { currentText, useText } from "@/shared/lib/text";

export function ChannelPeopleAddScreen() {
  const { t } = useText();
  const { theme } = useUniwind();
  const { serverId = "", channelId = "" } = useLocalSearchParams<{ serverId?: string; channelId?: string }>();
  const { session } = useMobileSession();
  const { teamDirectory } = useMobileWorkspace();
  const { model, snapshot, server, channel, people, canManage } = useChatPeople(serverId, channelId);
  const [earlier, setEarlier] = useState(false);
  const directory = usePeopleDirectory(snapshot.canInvite);
  const members = useQuery({
    queryKey: queryKeys.serverMembers(useQueryScope(), serverId),
    enabled: canManage,
    retry: false,
    gcTime: 0,
    queryFn: () => runTeamEffect(teamDirectory.listMembers(serverId)),
  });
  if (!channel || !canManage)
    return (
      <SettingsContent>
        <SettingsNote>{channel ? sourceText("error.chat.inviteManage") : t("mobile.channel.form.gone")}</SettingsNote>
      </SettingsContent>
    );
  const inChat = new Set(people.map((person) => person.memberId));
  const emails = new Map(members.data?.map((member) => [member.membershipId, member.email.toLowerCase()]));
  const taken = new Set([
    ...people.flatMap(({ memberId }) => emails.get(memberId) ?? []),
    ...snapshot.guests.flatMap((guest) => guest.email?.toLowerCase() ?? []),
  ]);
  const invitable = mergeInvitablePeople({
    directory: directory.people,
    known: [],
    earlier: snapshot.entries
      .filter(isOpenChatInvite)
      .map((entry) => ({ email: entry.email, name: entry.name, avatarUrl: null })),
    ownEmail: session?.user.email ?? null,
    taken,
  });
  const candidates = snapshot.team
    .filter((person) => !inChat.has(person.memberId) || snapshot.rows[`member:${person.memberId}`])
    .filter((person) => person.memberId !== server?.membershipId)
    .map((person) => ({ ...person, email: emails.get(person.memberId) ?? null }));
  async function invite(row: InviteRow): Promise<void> {
    const result = await model.invite(row, earlier);
    void haptics.notification(result ? "success" : "error");
    if (!result) return;
    AccessibilityInfo.announceForAccessibility(
      currentText().t(result === "added" ? "chat-invitations.add.addedName" : "chat-invitations.add.invitedName", {
        name: row.name,
      }),
    );
  }
  const old = !snapshot.loading && !snapshot.canInvite && !snapshot.error;
  return (
    <SettingsContent>
      <SettingsSection>
        <SettingsRow
          disclosure={false}
          trailing={
            <SettingsSwitch
              value={earlier}
              disabled={false}
              dark={theme === "dark"}
              label={t("chat-invitations.add.earlier")}
              onValueChange={(value) => {
                void haptics.selection();
                setEarlier(value);
              }}
            />
          }
        >
          <Typography.Paragraph>{t("chat-invitations.add.earlier")}</Typography.Paragraph>
        </SettingsRow>
      </SettingsSection>
      {old ? (
        <SettingsNote>{sourceText("error.chat.guestHostUpdate", { computer: server?.name ?? "" })}</SettingsNote>
      ) : null}
      <PeopleInvitePicker
        members={candidates}
        people={invitable}
        taken={taken}
        loading={snapshot.loading || directory.loading}
        loadError={directory.error}
        onRetry={directory.retry}
        alreadyInText={t("chat-invitations.add.alreadyIn")}
        canInvite={snapshot.canInvite}
        stateOf={model.stateOf}
        onInvite={(row) => void invite(row)}
        onUndo={(row) => void model.undo(row).then((done) => void haptics.notification(done ? "success" : "error"))}
      />
      {snapshot.error ? (
        <SettingsSection
          footer={
            <Typography.Paragraph accessibilityRole="alert" type="body-xs" className="text-danger-text">
              {snapshot.error}
            </Typography.Paragraph>
          }
        >
          <SettingsRow disclosure={false} onPress={() => void model.load()}>
            <Typography.Paragraph className="text-accent">{t("common.tryAgain")}</Typography.Paragraph>
          </SettingsRow>
        </SettingsSection>
      ) : null}
    </SettingsContent>
  );
}
