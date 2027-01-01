import { Button, Typography } from "heroui-native";
import { Alert } from "react-native";
import { PersonFace } from "@/features/invited-chats/components/person-face";
import { shareableInviteUrl } from "@/features/links/model/invite-link";
import { SettingsRow, SettingsSection } from "@/features/settings/components/settings-content";
import { haptics } from "@/shared/lib/haptics";
import { useText } from "@/shared/lib/text";
import { InviteLinkRows } from "./invite-link-rows";

export interface SentInvitationView {
  inviteId: string;
  userId: string | null;
  name: string;
  text: string;
  link: string | null;
  again: boolean;
  cancel: boolean;
}

/** The invitations that wait for an answer or need a new one. A tap on an open invitation cancels it. */
export function SentInvitationRows({
  title,
  entries,
  disabled,
  againLabel,
  onAgain,
  onCancel,
}: {
  title: string;
  entries: readonly SentInvitationView[];
  disabled: boolean;
  againLabel: string;
  onAgain: (inviteId: string) => void;
  onCancel: (inviteId: string) => void;
}) {
  const { t } = useText();
  if (entries.length === 0) return null;
  const askCancel = (entry: SentInvitationView) =>
    Alert.alert(t("mobile.server.members.revokeTitle"), t("mobile.server.members.revokeBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("mobile.server.members.revoke"),
        style: "destructive",
        onPress: () => onCancel(entry.inviteId),
      },
    ]);
  return (
    <SettingsSection title={title}>
      {entries.flatMap((entry) => [
        <SettingsRow
          key={entry.inviteId}
          disclosure={false}
          leading={<PersonFace person={{ memberId: entry.userId ?? entry.name, name: entry.name }} size={36} />}
          supportingText={entry.text}
          trailing={
            entry.again ? (
              <Button
                size="sm"
                variant="secondary"
                isDisabled={disabled}
                onPress={() => {
                  void haptics.impact("soft");
                  onAgain(entry.inviteId);
                }}
              >
                <Button.Label>{againLabel}</Button.Label>
              </Button>
            ) : entry.cancel ? (
              <Button
                size="sm"
                variant="ghost"
                isDisabled={disabled}
                accessibilityLabel={t("chat-invitations.people.cancel", { name: entry.name })}
                onPress={() => {
                  void haptics.impact("soft");
                  askCancel(entry);
                }}
              >
                <Button.Label>{t("mobile.server.members.revoke")}</Button.Label>
              </Button>
            ) : undefined
          }
        >
          <Typography.Paragraph numberOfLines={1}>{entry.name}</Typography.Paragraph>
        </SettingsRow>,
        entry.link ? (
          <InviteLinkRows key={`${entry.inviteId}:link`} url={shareableInviteUrl(entry.link)} name={entry.name} />
        ) : null,
      ])}
    </SettingsSection>
  );
}
