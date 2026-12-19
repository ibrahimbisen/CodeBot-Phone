import type { IncomingChatInvitation } from "@codebot/contracts/chat-invitations";
import { useIsFocused } from "expo-router";
import { Button, Typography } from "heroui-native";
import { useThemeColor } from "heroui-native/hooks";
import X from "lucide-react-native/icons/x";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Pressable, View } from "react-native";
import { useCSSVariable } from "uniwind";
import { HostedChatLogo } from "@/features/invited-chats/components/hosted-chat-logo";
import { PersonFace } from "@/features/invited-chats/components/person-face";
import { useMobileWorkspaceActions } from "@/features/workspace/context/mobile-workspace-context";
import { serverAccent } from "@/features/workspace/model/server-order";
import { ProfileAvatar } from "@/shared/components/profile-avatar";
import { haptics } from "@/shared/lib/haptics";
import { useText } from "@/shared/lib/text";
import { typeScale } from "@/shared/lib/type-scale";
import { useAppActive } from "@/shared/lib/use-app-active";

const CARDS_SHOWN = 2;
const LOGO_SIZE = 52;

export function useInvitations() {
  const { invitations } = useMobileWorkspaceActions();
  return useSyncExternalStore(invitations.subscribe, invitations.snapshot);
}

export function InvitationCards() {
  const { t } = useText();
  const { invitations: store } = useMobileWorkspaceActions();
  const { invitations, pending, errors, notice } = useInvitations();
  const [expanded, setExpanded] = useState(false);
  const focused = useIsFocused();
  const appActive = useAppActive();
  const shown = useMemo(
    () => (expanded ? invitations : invitations.slice(0, CARDS_SHOWN)),
    [expanded, invitations],
  );
  useEffect(() => {
    store.setVisible(focused && appActive ? shown.map((item) => item.inviteId) : []);
    return () => store.setVisible([]);
  }, [store, shown, focused, appActive]);
  const extra = invitations.length - CARDS_SHOWN;
  const noticeName = notice?.name?.trim() || t("chat-invitations.card.fallbackName");
  if (invitations.length === 0 && !notice) return null;
  return (
    <View className="gap-2.5 px-4 pt-1 pb-3">
      {shown.map((invitation) => (
        <InvitationCard
          key={invitation.inviteId}
          invitation={invitation}
          accepting={pending[invitation.inviteId] === "accept"}
          error={errors[invitation.inviteId] ?? null}
          onAccept={() => {
            void haptics.impact("soft");
            void store.accept(invitation.inviteId);
          }}
          onDecline={() => {
            void haptics.impact("soft");
            void store.decline(invitation.inviteId);
          }}
        />
      ))}
      {extra > 0 ? (
        <Button size="sm" variant="ghost" className="self-center" onPress={() => setExpanded(!expanded)}>
          <Button.Label>
            {expanded ? t("chat-invitations.card.fewer") : t("chat-invitations.card.more", { count: extra })}
          </Button.Label>
        </Button>
      ) : null}
      {notice ? (
        <View accessibilityLiveRegion="polite" className="gap-2 rounded-3xl bg-control px-4 py-3">
          <View className="flex-row items-center gap-3">
            <Typography.Paragraph className="flex-1" style={typeScale.body}>
              {notice.error ??
                (notice.kind === "blocked"
                  ? t("chat-invitations.card.blocked", { name: noticeName })
                  : t(`chat-invitations.card.${notice.kind}`))}
            </Typography.Paragraph>
            <CloseButton onPress={store.dismissNotice} />
          </View>
          {notice.kind === "declined" ? (
            <Button
              size="sm"
              variant="secondary"
              className="self-start"
              isDisabled={notice.pending}
              onPress={() => void store.block()}
            >
              <Button.Label>{t("chat-invitations.card.block", { name: noticeName })}</Button.Label>
            </Button>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function CloseButton({ onPress }: { onPress: () => void }) {
  const { t } = useText();
  const muted = String(useThemeColor("muted"));
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t("common.close")} hitSlop={12} onPress={onPress}>
      <X color={muted} size={18} strokeWidth={2} />
    </Pressable>
  );
}

function InvitationCard({
  invitation,
  accepting,
  error,
  onAccept,
  onDecline,
}: {
  invitation: IncomingChatInvitation;
  accepting: boolean;
  error: string | null;
  onAccept: () => void;
  onDecline: () => void;
}) {
  const { t } = useText();
  const surface = String(useCSSVariable("--codebot-bg-control"));
  const wholeServer = invitation.kind === "server";
  const sender = invitation.from.name?.trim() || t("chat-invitations.card.fallbackName");
  const host = { memberId: invitation.from.userId, name: sender, avatarUrl: invitation.from.avatarUrl };
  const from = t("chat-invitations.card.from", { name: sender });
  const scope = wholeServer
    ? t("chat-invitations.server.card.scope", {
        role: t(invitation.role === "admin" ? "mobile.server.role.admin" : "mobile.server.role.member"),
      })
    : null;
  return (
    <View className="gap-3.5 rounded-3xl bg-control p-4" style={{ borderCurve: "continuous" }}>
      <View
        accessible
        accessibilityLabel={[
          t(wholeServer ? "chat-invitations.server.card.label" : "guest-chat.invite.label", {
            name: invitation.chatName,
          }),
          from,
          scope,
        ]
          .filter(Boolean)
          .join(". ")}
        className="flex-row items-center gap-3.5"
      >
        {wholeServer ? (
          <View style={{ width: LOGO_SIZE, height: LOGO_SIZE }}>
            <View style={{ position: "absolute", right: 0, bottom: 0 }}>
              <ProfileAvatar name={invitation.chatName} accent={serverAccent(invitation.hostId)} size={42} />
            </View>
            <View className="absolute top-0 left-0 rounded-full p-0.5" style={{ backgroundColor: surface }}>
              <PersonFace person={host} size={20} />
            </View>
          </View>
        ) : (
          <HostedChatLogo
            id={invitation.hostId}
            name={invitation.chatName}
            host={host}
            size={LOGO_SIZE}
            ringColor={surface}
          />
        )}
        <View className="min-w-0 flex-1 gap-0.5">
          <Typography.Paragraph className="font-semibold" numberOfLines={2} style={typeScale.chatName}>
            {invitation.chatName}
          </Typography.Paragraph>
          <Typography.Paragraph className="text-text-secondary" numberOfLines={2} style={typeScale.chatDetail}>
            {from}
          </Typography.Paragraph>
        </View>
      </View>
      {scope ? (
        <Typography.Paragraph className="text-text-secondary" style={typeScale.body}>
          {scope}
        </Typography.Paragraph>
      ) : null}
      {error ? (
        <Typography.Paragraph accessibilityRole="alert" className="text-danger-text" style={typeScale.body}>
          {error}
        </Typography.Paragraph>
      ) : null}
      <View className="flex-row gap-2.5">
        <Button className="flex-1" size="md" variant="primary" isDisabled={accepting} onPress={onAccept}>
          <Button.Label>{t("chat-invitations.card.accept")}</Button.Label>
        </Button>
        <Button
          className="flex-1 bg-background"
          size="md"
          variant="tertiary"
          isDisabled={accepting}
          onPress={onDecline}
        >
          <Button.Label>{t("chat-invitations.card.decline")}</Button.Label>
        </Button>
      </View>
    </View>
  );
}
