import { installServerCommand, type ServerClaim } from "@codebot/contracts/hosted-servers";
import * as Clipboard from "expo-clipboard";
import { router, Stack } from "expo-router";
import { Button, Spinner, Typography } from "heroui-native";
import { useThemeColor } from "heroui-native/hooks";
import Check from "lucide-react-native/icons/check";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import CircleCheck from "lucide-react-native/icons/circle-check";
import Copy from "lucide-react-native/icons/copy";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { createMobileServerClaim } from "@/features/auth/api/mobile-auth";
import { useMobileSession } from "@/features/auth/context/mobile-session-context";
import { useMobileWorkspace, useMobileWorkspaceActions } from "@/features/workspace/context/mobile-workspace-context";
import { showsOnline } from "@/features/workspace/model/server-status";
import { SheetScrollView } from "@/shared/components/sheet-scroll-view";
import { formatTimer, useSecondsUntil } from "@/shared/lib/countdown";
import { haptics } from "@/shared/lib/haptics";
import { useText } from "@/shared/lib/text";

const NEW_SERVER_CHECK_MS = 5_000;
const COPIED_MS = 2_000;

type ClaimStep = "making" | "waiting" | "expired" | "failed";

interface ClaimState {
  step: ClaimStep;
  claim: ServerClaim | null;
  error: string | null;
  knownIds: readonly string[];
}

/** "New server on another computer": a one-time install command for a Linux computer of this account. */
export function InstallServerScreen() {
  const { t, errorMessage } = useText();
  const [foreground, success, warning, danger] = useThemeColor(["foreground", "success", "warning", "danger"]);
  const { session } = useMobileSession();
  const { servers } = useMobileWorkspace();
  const { reloadServerList, reconnectServer, selectServer } = useMobileWorkspaceActions();
  const serversRef = useRef(servers);
  serversRef.current = servers;
  const [state, setState] = useState<ClaimState>({ step: "making", claim: null, error: null, knownIds: [] });
  const request = useRef(0);

  const newCommand = useCallback(async () => {
    const current = ++request.current;
    setState({ step: "making", claim: null, error: null, knownIds: serversRef.current.map((server) => server.id) });
    try {
      if (!session) throw new Error(t("mobile.server.install.failed"));
      const claim = await createMobileServerClaim(session);
      if (current !== request.current) return;
      setState((draft) => ({ ...draft, step: "waiting", claim }));
    } catch (cause) {
      if (current !== request.current) return;
      setState((draft) => ({
        ...draft,
        step: "failed",
        error: errorMessage(cause, t("mobile.server.install.failed")),
      }));
    }
  }, [errorMessage, session, t]);

  useEffect(() => {
    void newCommand();
    return () => {
      request.current += 1;
    };
  }, [newCommand]);

  const remaining = useSecondsUntil(state.claim?.expiresAt ?? 0);
  const expired = state.step === "expired" || (state.step === "waiting" && remaining <= 0);
  useEffect(() => {
    if (state.step === "waiting" && state.claim && remaining <= 0)
      setState((draft) => (draft.step === "waiting" ? { ...draft, step: "expired" } : draft));
  }, [remaining, state.claim, state.step]);

  const watching = state.step === "waiting" || state.step === "expired";
  const known = new Set(state.knownIds);
  const newServer = watching ? servers.find((server) => !known.has(server.id)) : undefined;
  const connected = showsOnline(newServer);
  const newServerRef = useRef(newServer);
  newServerRef.current = newServer;

  useEffect(() => {
    if (!watching) return;
    let busy = false;
    const timer = setInterval(() => {
      if (busy) return;
      const server = newServerRef.current;
      if (showsOnline(server)) return;
      busy = true;
      const work = server ? reconnectServer(server.id) : reloadServerList();
      void work
        .catch(() => undefined)
        .finally(() => {
          busy = false;
        });
    }, NEW_SERVER_CHECK_MS);
    return () => clearInterval(timer);
  }, [reconnectServer, reloadServerList, watching]);

  const command = state.claim ? installServerCommand(state.claim.claim) : "";

  return (
    <SheetScrollView className="bg-sheet" contentContainerClassName="gap-5 px-5 pb-safe-offset-5 pt-5">
      <Stack.Screen options={{ title: t("mobile.server.install.title") }} />
      <View className="gap-2">
        <Typography.Paragraph type="body-sm" className="text-text-secondary">
          {t("mobile.server.install.description")}
        </Typography.Paragraph>
        <Typography.Paragraph type="body-xs" className="text-text-secondary">
          {t("mobile.server.install.requirements")}
        </Typography.Paragraph>
      </View>

      {state.step === "making" ? (
        <View className="flex-row items-center gap-3 py-2" accessibilityRole="progressbar">
          <Spinner size="sm" color={String(foreground)} />
          <Typography.Paragraph className="text-text-secondary">
            {t("mobile.server.install.making")}
          </Typography.Paragraph>
        </View>
      ) : state.step === "failed" ? (
        <View className="gap-3">
          <View className="flex-row items-start gap-3">
            <CircleAlert size={20} strokeWidth={1.8} color={danger} />
            <Typography.Paragraph accessibilityRole="alert" className="flex-1 text-danger-text">
              {state.error}
            </Typography.Paragraph>
          </View>
          <Button size="lg" variant="secondary" onPress={() => void newCommand()}>
            <Button.Label className="font-sans font-semibold">{t("common.tryAgain")}</Button.Label>
          </Button>
        </View>
      ) : (
        <View className="gap-3">
          <View className={`rounded-grouped bg-grouped px-4 py-3.5 ${expired ? "opacity-50" : ""}`}>
            <Typography.Paragraph type="body-sm" className="font-mono" selectable={!expired}>
              {command}
            </Typography.Paragraph>
          </View>
          {expired ? null : (
            <>
              <View className="flex-row gap-3">
                <CopyButton label={t("mobile.server.install.copy")} text={command} />
                <CopyButton
                  label={t("mobile.server.install.copyForAgent")}
                  text={t("mobile.server.install.agentPrompt", { command })}
                />
              </View>
              <View className="flex-row items-center justify-between gap-3">
                <Typography.Paragraph type="body-xs" className="flex-1 text-text-secondary">
                  {t("mobile.server.install.expiresIn", { time: formatTimer(remaining) })}
                </Typography.Paragraph>
                <Pressable
                  accessibilityRole="button"
                  className="min-h-11 justify-center"
                  hitSlop={8}
                  onPress={() => {
                    void haptics.impact("soft");
                    void newCommand();
                  }}
                >
                  <Typography.Paragraph type="body-sm" weight="semibold">
                    {t("mobile.server.install.newCommand")}
                  </Typography.Paragraph>
                </Pressable>
              </View>
            </>
          )}
          <View className="flex-row items-center gap-3 py-1" accessibilityLiveRegion="polite">
            {newServer ? (
              connected ? (
                <CircleCheck size={20} strokeWidth={1.8} color={success} />
              ) : (
                <Spinner size="sm" color={String(foreground)} />
              )
            ) : expired ? (
              <CircleAlert size={20} strokeWidth={1.8} color={warning} />
            ) : (
              <Spinner size="sm" color={String(foreground)} />
            )}
            <Typography.Paragraph className="flex-1 text-text-secondary">
              {newServer
                ? connected
                  ? t("mobile.server.install.connected", { name: newServer.name })
                  : t("mobile.server.install.starting", { name: newServer.name })
                : expired
                  ? t("mobile.server.install.expired")
                  : t("mobile.server.install.waiting")}
            </Typography.Paragraph>
          </View>
        </View>
      )}

      {expired && !newServer ? (
        <Button size="lg" onPress={() => void newCommand()}>
          <Button.Label className="font-sans font-semibold">{t("mobile.server.install.newCommand")}</Button.Label>
        </Button>
      ) : state.step === "waiting" || state.step === "expired" ? (
        <Button
          size="lg"
          isDisabled={!newServer || !connected}
          onPress={() => {
            if (!newServer) return;
            void haptics.impact("soft");
            selectServer(newServer.id);
            router.dismissTo("/connected");
          }}
        >
          <Button.Label className="font-sans font-semibold">{t("mobile.server.install.open")}</Button.Label>
        </Button>
      ) : null}
    </SheetScrollView>
  );
}

function CopyButton({ label, text }: { label: string; text: string }) {
  const { t } = useText();
  const [foreground] = useThemeColor(["foreground"]);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);
  const Icon = copied ? Check : Copy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      className="h-12 flex-1 flex-row items-center justify-center gap-2 rounded-2xl bg-control px-3"
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
      onPress={() => {
        void Clipboard.setStringAsync(text).then(
          () => {
            void haptics.notification("success");
            setCopied(true);
          },
          () => undefined,
        );
      }}
    >
      <Icon size={18} strokeWidth={1.8} color={foreground} />
      <Typography.Paragraph weight="medium" numberOfLines={1}>
        {copied ? t("mobile.server.install.copied") : label}
      </Typography.Paragraph>
    </Pressable>
  );
}
