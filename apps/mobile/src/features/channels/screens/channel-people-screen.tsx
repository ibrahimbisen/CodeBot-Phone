import { router, useLocalSearchParams } from "expo-router";
import { Button, Typography } from "heroui-native";
import { useState } from "react";
import { Alert } from "react-native";
import { useChatPeople } from "@/features/channels/components/use-chat-people";
import { SentInvitationRows } from "@/features/invitations/components/sent-invitation-rows";
import { chatInviteStateView } from "@/features/invitations/model/invite-time";
import { PersonFace } from "@/features/invited-chats/components/person-face";
import { HeaderAddAction } from "@/features/servers/components/header-add-action";
import {
  SettingsContent,
  SettingsNote,
  SettingsRow,
  SettingsSection,
} from "@/features/settings/components/settings-content";
import { haptics } from "@/shared/lib/haptics";
import { useText } from "@/shared/lib/text";

export function ChannelPeopleScreen() {
  const { t, format } = useText();
  const { serverId = "", channelId = "" } = useLocalSearchParams<{ serverId?: string; channelId?: string }>();
  const { model, snapshot, server, channel, people, canManage } = useChatPeople(serverId, channelId);
  const [busy, setBusy] = useState(false);
  if (!channel)
    return (
      <SettingsContent>
        <SettingsNote>{t("mobile.channel.form.gone")}</SettingsNote>
      </SettingsContent>
    );
  const names = new Map([...snapshot.guests, ...snapshot.team].map((person) => [person.memberId, person]));
  const guestIds = new Set(snapshot.guests.map((guest) => guest.memberId));
  const now = Date.now();
  async function run(work: Promise<boolean>): Promise<void> {
    setBusy(true);
    const done = await work;
    setBusy(false);
    void haptics.notification(done ? "success" : "error");
  }
  const askRemove = (memberId: string, name: string) => {
    void haptics.impact("soft");
    Alert.alert(t("chat-invitations.people.remove", { name }), undefined, [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("common.remove"), style: "destructive", onPress: () => void run(model.remove(memberId)) },
    ]);
  };
  return (
    <SettingsContent>
      {canManage ? (
        <HeaderAddAction
          label={t("chat-invitations.add.title")}
          onPress={() =>
            router.push({ pathname: "/channel-info/[channelId]/people-add", params: { channelId, serverId } })
          }
        />
      ) : null}
      {people.length > 0 ? (
        <SettingsSection title={t("chat-invitations.people.inChat")}>
          {people.map(({ memberId }) => {
            const self = memberId === server?.membershipId;
            const known = names.get(memberId);
            const name = known?.name ?? t("mobile.chat.speaker.memberFallback");
            return (
              <SettingsRow
                key={memberId}
                disclosure={false}
                leading={<PersonFace person={{ memberId, name, avatarUrl: known?.avatarUrl ?? null }} size={36} />}
                supportingText={guestIds.has(memberId) ? t("chat-invitations.people.badge") : undefined}
                trailing={
                  canManage && !self && people.length > 1 ? (
                    <Button size="sm" variant="ghost" isDisabled={busy} onPress={() => askRemove(memberId, name)}>
                      <Button.Label>{t("common.remove")}</Button.Label>
                    </Button>
                  ) : undefined
                }
              >
                <Typography.Paragraph numberOfLines={1}>
                  {self ? t("mobile.server.members.you", { name }) : name}
                </Typography.Paragraph>
              </SettingsRow>
            );
          })}
        </SettingsSection>
      ) : null}
      {canManage ? (
        <SettingsSection>
          <SettingsRow
            onPress={() =>
              router.push({ pathname: "/channel-info/[channelId]/people-add", params: { channelId, serverId } })
            }
          >
            <Typography.Paragraph className="text-accent">{t("chat-invitations.add.title")}</Typography.Paragraph>
          </SettingsRow>
        </SettingsSection>
      ) : null}
      {canManage ? (
        <SentInvitationRows
          title={t("chat-invitations.people.invited")}
          disabled={busy}
          againLabel={t("chat-invitations.people.inviteAgain")}
          entries={snapshot.entries.map((entry) => {
            const view = chatInviteStateView(entry, now, t, format);
            const link = view.link ? (snapshot.links[entry.inviteId] ?? null) : null;
            return {
              inviteId: entry.inviteId,
              userId: entry.userId,
              name: entry.name ?? entry.email,
              text: view.text,
              link,
              again: view.again,
              cancel: view.open,
            };
          })}
          onAgain={(inviteId) => {
            const entry = snapshot.entries.find((item) => item.inviteId === inviteId);
            if (entry) void run(model.inviteAgain(entry));
          }}
          onCancel={(inviteId) => void run(model.cancel(inviteId))}
        />
      ) : null}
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
