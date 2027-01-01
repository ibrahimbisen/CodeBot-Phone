import type { AppFormat, MobileTranslate } from "@codebot/i18n/mobile";
import { sourceText as englishText } from "@codebot/i18n/source";
import { runTeamEffect } from "@codebot/team-client";
import type { RemoteInvitePreview } from "@codebot/team-client/remote-directory";
import type { UserErrorDetails } from "@codebot/user-errors";
import * as Clipboard from "expo-clipboard";
import { type Href, router } from "expo-router";
import { usePreventRemove } from "expo-router/react-navigation";
import { Button, Spinner, Typography } from "heroui-native";
import { useThemeColor } from "heroui-native/hooks";
import CircleCheck from "lucide-react-native/icons/circle-check";
import ClipboardPaste from "lucide-react-native/icons/clipboard-paste";
import ScanLine from "lucide-react-native/icons/scan-line";
import Server from "lucide-react-native/icons/server";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { AppState, Keyboard, Pressable, View } from "react-native";

import { useMobileSession } from "@/features/auth/context/mobile-session-context";
import { invitedChatName, isInvitedChatHost } from "@/features/invited-chats/model/invited-chat";
import { type InviteRead, readInvite } from "@/features/links/model/invite-link";
import { isFinalRefusal } from "@/features/links/model/kept-invitation";
import { LocalServerOptions, type LocalServerPathname } from "@/features/servers/components/local-server-options";
import { SERVER_ROLE_KEYS } from "@/features/servers/model/server-role";
import { useMobileWorkspace } from "@/features/workspace/context/mobile-workspace-context";
import { useLiveServerRecovery } from "@/features/workspace/context/server-recovery-countdown";
import { ErrorReference } from "@/shared/components/error-reference";
import { SheetFormField } from "@/shared/components/sheet-form-field";
import { SheetScrollView } from "@/shared/components/sheet-scroll-view";
import { readClipboardText } from "@/shared/lib/clipboard";
import { haptics } from "@/shared/lib/haptics";
import { isIOS } from "@/shared/lib/platform";
import { currentText, useText } from "@/shared/lib/text";

const INVITE_PLACEHOLDER = "https://…/join";

function refusedLink(text: string, read: InviteRead): UserErrorDetails | null {
  if (read.kind === "invite" || !text.includes("://")) return null;
  const message =
    read.kind === "otherService"
      ? englishText("error.remote.inviteOtherService")
      : currentText().t("mobile.link.unavailable.description");
  return { message, reference: null };
}

function describeInvite(
  preview: RemoteInvitePreview,
  chat: string | null,
  t: MobileTranslate,
  format: AppFormat,
): string {
  if (chat !== null)
    return preview.fromName
      ? t("chat-invitations.page.invites", { name: preview.fromName, chat })
      : t("chat-invitations.people.badge");
  if (preview.permanent) return t("mobile.server.invite.noExpiry", { role: t(SERVER_ROLE_KEYS[preview.role]) });
  const expires = format.date(new Date(preview.expiresAt), {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  return t("mobile.server.invite.expires", { role: t(SERVER_ROLE_KEYS[preview.role]), date: expires });
}

export function AddServerScreen({
  initialInvite = "",
  onInviteSettled,
  onJoined,
  scanHref = "/add-server/scan",
  underHeader = false,
  localServerPathname,
}: {
  initialInvite?: string;
  /** The link was used, or the service refused it for good. */
  onInviteSettled?: () => void;
  onJoined?: () => void;
  scanHref?: Href;
  underHeader?: boolean;
  localServerPathname?: LocalServerPathname;
} = {}) {
  const { t, format, errorDetails, sourceText } = useText();
  const [foreground, accentForeground, success] = useThemeColor(["foreground", "accent-foreground", "success"]);
  const { addRemoteServer, servers, invitedServers, teamDirectory } = useMobileWorkspace();
  const { session } = useMobileSession();
  const [joinedId, setJoinedId] = useState<string | null>(null);
  const joinedServer = useLiveServerRecovery(
    servers.find((server) => server.id === joinedId) ?? invitedServers.find((server) => server.id === joinedId),
  );
  const [inviteLink, setInviteLink] = useState(initialInvite);
  const [request, setRequest] = useState(() => {
    const read = readInvite(initialInvite, session?.apiUrl);
    return read.kind === "invite" ? { url: read.url } : null;
  });
  const reviewedInvite = request?.url ?? null;
  const [preview, setPreview] = useState<RemoteInvitePreview | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const invitedChat =
    preview && isInvitedChatHost({ name: preview.hostName, role: preview.role }, undefined)
      ? (preview.chatName ?? invitedChatName(preview.hostName))
      : null;
  const [error, setError] = useState<UserErrorDetails | null>(() =>
    refusedLink(initialInvite, readInvite(initialInvite, session?.apiUrl)),
  );
  const [joining, setJoining] = useState(false);
  const [openingChat, setOpeningChat] = useState<string | null>(null);
  const joinInFlight = useRef(false);
  usePreventRemove(joining && openingChat === null, () => {});
  useEffect(() => {
    if (openingChat === null) return;
    router.dismissTo("/connected");
    router.push({ pathname: "/invited-chat/[serverId]", params: { serverId: openingChat } });
  }, [openingChat]);

  useEffect(() => {
    let active = true;
    setPreview(null);
    if (!request) {
      setPreviewing(false);
      return;
    }
    setError(null);
    setPreviewing(true);
    void runTeamEffect(teamDirectory.previewInvite(request.url)).then(
      (value) => {
        if (!active) return;
        setPreview(value);
        setPreviewing(false);
      },
      (cause) => {
        if (isFinalRefusal(cause)) onInviteSettled?.();
        if (!active) return;
        const text = currentText();
        setError(text.errorDetails(cause, text.t("mobile.server.invite.loadFailed")));
        setPreviewing(false);
      },
    );
    return () => {
      active = false;
    };
  }, [request, teamDirectory, onInviteSettled]);

  function changeLink(value: string): void {
    const read = readInvite(value, session?.apiUrl);
    const url = read.kind === "invite" ? read.url : null;
    setInviteLink(url ?? value);
    setRequest((current) => (url === null ? null : current?.url === url ? current : { url }));
    if (url === null) setError(refusedLink(value, read));
  }

  async function joinServer(): Promise<void> {
    if (!reviewedInvite || !preview || previewing || joinInFlight.current) return;
    joinInFlight.current = true;
    Keyboard.dismiss();
    setJoining(true);
    setError(null);
    try {
      const serverId = await addRemoteServer({ inviteUrl: reviewedInvite });
      onInviteSettled?.();
      void haptics.notification("success");
      if (invitedChat !== null) {
        setOpeningChat(serverId);
        return;
      }
      setJoinedId(serverId);
    } catch (cause) {
      if (isFinalRefusal(cause)) onInviteSettled?.();
      setError(errorDetails(cause, t("mobile.server.invite.joinFailed")));
      void haptics.notification("error");
      joinInFlight.current = false;
    }
    setJoining(false);
  }

  const connected = joinedServer?.state === "online";
  const joinStatus = joinedServer?.connectionMessage
    ? sourceText(joinedServer.connectionMessage)
    : t("common.connecting");
  const joinedStatus = (name: string | undefined, status: string) =>
    name ? t("mobile.server.join.joinedNamed", { name, status }) : t("mobile.server.join.joined", { status });

  return (
    <SheetScrollView
      scrollEdgeEffect={false}
      className="bg-sheet"
      contentContainerClassName={`gap-6 px-5 pb-safe-offset-5 ${underHeader ? "pt-4" : "pt-12"}`}
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
    >
      <View className="items-center gap-2 px-4">
        {joinedId ? (
          <View className="mb-2 size-16 items-center justify-center rounded-full bg-control">
            {connected ? (
              <CircleCheck size={34} strokeWidth={1.8} color={success} />
            ) : (
              <Spinner size="md" color={String(foreground)} />
            )}
          </View>
        ) : null}
        <Typography.Heading type="h3" align="center">
          {joinedId
            ? connected
              ? t("mobile.server.join.connected")
              : t("mobile.server.join.accepted")
            : invitedChat !== null
              ? t("guest-chat.join.title", { name: invitedChat })
              : t("mobile.server.join.title")}
        </Typography.Heading>
        <Typography.Paragraph type="body-sm" align="center" className="max-w-80 text-text-secondary">
          {joinedId
            ? connected && joinedServer
              ? t("mobile.server.join.connectedTo", { name: joinedServer.name })
              : joinedStatus(joinedServer?.name, joinStatus)
            : t(invitedChat !== null ? "guest-chat.join.description" : "mobile.server.join.description")}
        </Typography.Paragraph>
        {joinedId && !connected ? (
          <ErrorReference reference={joinedServer?.connectionFailure?.reference} align="center" />
        ) : null}
      </View>

      {joinedId ? (
        <Button
          size="lg"
          onPress={() => {
            void haptics.impact("soft");
            if (onJoined) onJoined();
            else router.back();
          }}
        >
          <Button.Label className="font-sans font-semibold">{t("common.done")}</Button.Label>
        </Button>
      ) : (
        <View className="gap-4">
          <View className="gap-3">
            <SheetFormField
              autoCapitalize="none"
              autoCorrect={false}
              editable={!joining}
              hideLabel
              inputMode="url"
              label={t("mobile.server.join.inviteLink")}
              maxLength={2_000}
              placeholder={INVITE_PLACEHOLDER}
              returnKeyType="go"
              value={inviteLink}
              onChangeText={changeLink}
              onSubmitEditing={() => void joinServer()}
            />
            <View className="flex-row gap-3">
              <PasteInviteButton disabled={joining} onPaste={changeLink} />
              <QuickAction
                accessibilityLabel={t("mobile.server.join.scan")}
                disabled={joining}
                icon={<ScanLine size={18} strokeWidth={1.8} color={foreground} />}
                label={t("mobile.server.join.scanShort")}
                onPress={() => {
                  Keyboard.dismiss();
                  router.push(scanHref);
                }}
              />
            </View>
          </View>

          {reviewedInvite ? (
            <View className="flex-row items-center gap-3 rounded-grouped bg-grouped px-4 py-3.5">
              <View className="size-11 items-center justify-center rounded-xl bg-accent">
                <Server color={accentForeground} size={21} strokeWidth={1.8} />
              </View>
              <View className="min-w-0 flex-1 gap-0.5">
                <Typography.Paragraph weight="semibold" numberOfLines={1}>
                  {invitedChat ??
                    preview?.hostName ??
                    (previewing ? t("mobile.server.invite.checking") : t("mobile.server.invite.unavailable"))}
                </Typography.Paragraph>
                <Typography.Paragraph type="body-xs" className="text-text-secondary" numberOfLines={1}>
                  {preview
                    ? describeInvite(preview, invitedChat, t, format)
                    : previewing
                      ? t("mobile.server.invite.verifying")
                      : t("mobile.server.invite.verifyRequired")}
                </Typography.Paragraph>
              </View>
              {previewing ? <Spinner size="sm" color={String(foreground)} /> : null}
            </View>
          ) : null}

          {error ? (
            <View className="items-center gap-1">
              <Typography.Paragraph accessibilityRole="alert" align="center" className="text-danger-text">
                {error.message}
              </Typography.Paragraph>
              <ErrorReference reference={error.reference} align="center" />
            </View>
          ) : null}

          {!inviteLink.trim() ? null : preview || !reviewedInvite || previewing ? (
            <Button size="lg" isDisabled={!preview || joining || previewing} onPress={() => void joinServer()}>
              <Button.Label className="font-sans font-semibold">
                {joining
                  ? t("mobile.server.join.joining")
                  : t(invitedChat !== null ? "guest-chat.join.button" : "mobile.server.join.submit")}
              </Button.Label>
            </Button>
          ) : (
            <Button size="lg" onPress={() => setRequest({ url: reviewedInvite })}>
              <Button.Label className="font-sans font-semibold">{t("common.tryAgain")}</Button.Label>
            </Button>
          )}

          {localServerPathname && !inviteLink.trim() ? <LocalServerOptions pathname={localServerPathname} /> : null}

          {underHeader ? null : (
            <Pressable
              accessibilityRole="button"
              className="min-h-11 items-center justify-center"
              disabled={joining}
              onPress={() => {
                void haptics.impact("soft");
                router.back();
              }}
            >
              <Typography.Paragraph weight="semibold" className="text-text-secondary">
                {t("common.cancel")}
              </Typography.Paragraph>
            </Pressable>
          )}
        </View>
      )}
    </SheetScrollView>
  );
}

const QUICK_ACTION_CLASS = `h-12 flex-1 overflow-hidden bg-control ${isIOS ? "" : "rounded-2xl"}`;
const QUICK_ACTION_SHAPE = isIOS ? ({ borderCurve: "continuous", borderRadius: 16 } as const) : null;

function QuickAction({
  accessibilityLabel,
  disabled,
  icon,
  label,
  onPress,
}: {
  accessibilityLabel?: string;
  disabled: boolean;
  icon: ReactNode;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      className={`${QUICK_ACTION_CLASS} flex-row items-center justify-center gap-2`}
      disabled={disabled}
      style={({ pressed }) => [QUICK_ACTION_SHAPE, { opacity: disabled ? 0.5 : pressed ? 0.6 : 1 }]}
      onPress={() => {
        void haptics.impact("soft");
        onPress();
      }}
    >
      {icon}
      <Typography.Paragraph weight="medium">{label}</Typography.Paragraph>
    </Pressable>
  );
}

function PasteInviteButton({ disabled, onPaste }: { disabled: boolean; onPaste: (value: string) => void }) {
  const { t } = useText();
  const [foreground] = useThemeColor(["foreground"]);
  const pasteable = useClipboardHasLink();
  return (
    <QuickAction
      disabled={disabled || !pasteable}
      icon={<ClipboardPaste size={18} strokeWidth={1.8} color={foreground} />}
      label={t("mobile.server.join.paste")}
      onPress={() => {
        void readClipboardText().then(
          (value) => {
            if (value) onPaste(value);
          },
          () => undefined,
        );
      }}
    />
  );
}

function useClipboardHasLink(): boolean {
  const [pasteable, setPasteable] = useState(false);
  useEffect(() => {
    let active = true;
    const check = () => {
      void Promise.all([Clipboard.hasStringAsync(), Clipboard.hasUrlAsync()]).then(
        ([text, url]) => {
          if (active) setPasteable(text || url);
        },
        () => undefined,
      );
    };
    check();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") check();
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);
  return pasteable;
}
