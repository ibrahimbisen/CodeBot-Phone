import { useLocalSearchParams } from "expo-router";
import { Typography } from "heroui-native";
import { useState } from "react";
import { Linking } from "react-native";
import { useUniwind } from "uniwind";
import { NotificationMatrix } from "@/features/push-notifications/components/notification-matrix";
import { pushNotificationsNative } from "@/features/push-notifications/push-notifications-native";
import { SettingsContent, SettingsRow, SettingsSection } from "@/features/settings/components/settings-content";
import { SettingsPicker, SettingsSwitch } from "@/features/settings/components/settings-controls";
import { saveLiveActivitiesPreference, useLiveActivitiesPreference } from "@/features/settings/model/live-activities";
import { LIVE_ACTIVITY_MODES, type LiveActivityMode } from "@/features/settings/model/live-activity-mode";
import { useMobileWorkspace } from "@/features/workspace/context/mobile-workspace-context";
import {
  savePushNotificationPreference,
  usePushNotificationPreference,
} from "@/features/settings/model/push-notifications";
import { haptics } from "@/shared/lib/haptics";
import { isAndroid } from "@/shared/lib/platform";
import { useText } from "@/shared/lib/text";

export function NotificationsSettingsScreen() {
  const { t } = useText();
  const { theme } = useUniwind();
  const { serverId, agentId } = useLocalSearchParams<{ serverId?: string; agentId?: string }>();
  const preference = usePushNotificationPreference();
  const liveActivities = useLiveActivitiesPreference();
  const [error, setError] = useState<string | null>(null);
  const [liveActivitiesError, setLiveActivitiesError] = useState<string | null>(null);
  const dark = theme === "dark";
  const busy = !preference.ready || preference.saving;
  const denied = preference.enabled && preference.permission === "denied";
  const soundAvailable = !busy && (preference.enabled || (!isAndroid && liveActivities.enabled));

  function save(change: Parameters<typeof savePushNotificationPreference>[0]) {
    setError(null);
    if (change.enabled !== undefined) {
    }
    if (change.preview !== undefined) {
    }
    if (change.threadReplies !== undefined) {
    }
    void savePushNotificationPreference(change).catch(() => {
      setError(t("mobile.settings.saveFailed"));
      void haptics.notification("error");
    });
  }

  const { servers } = useMobileWorkspace();
  const modeLabels: Record<LiveActivityMode, string> = {
    everything: t("mobile.settings.liveActivities.mode.everything"),
    agent: t("mobile.settings.liveActivities.mode.agent"),
    server: t("mobile.settings.liveActivities.mode.server"),
    off: t("mobile.settings.liveActivities.mode.off"),
  };
  const pickedServer = servers.find((server) => server.id === liveActivities.serverId) ?? servers[0];

  function saveLiveActivities(mode: LiveActivityMode, serverId: string | null) {
    setLiveActivitiesError(null);
    void saveLiveActivitiesPreference({ mode, serverId }).catch(() =>
      setLiveActivitiesError(t("mobile.settings.saveFailed")),
    );
  }

  return (
    <SettingsContent>
      <NotificationMatrix initialServerId={serverId} highlightAgentId={agentId} />
      <SettingsSection
        title={t("mobile.settings.notifications.thisPhone")}
        footer={
          error ??
          (denied
            ? t(isAndroid ? "mobile.settings.notifications.deniedAndroid" : "mobile.settings.notifications.denied")
            : isAndroid
              ? `${t("mobile.settings.notifications.footerAndroid")}\n\n${t("mobile.settings.notifications.previewFooterAndroid")}\n\n${t("mobile.settings.notifications.threadRepliesFooter")}`
              : `${t("mobile.settings.notifications.footer")}\n\n${t("mobile.settings.notifications.previewFooter")}\n\n${t("mobile.settings.notifications.threadRepliesFooter")}`)
        }
      >
        <SettingsRow>
          <SettingsSwitch
            value={preference.enabled}
            disabled={busy}
            label={t("mobile.settings.notifications.toggle")}
            dark={dark}
            onValueChange={(enabled) => save({ enabled })}
          />
        </SettingsRow>
        {denied ? (
          <SettingsRow disclosure={false} onPress={() => void Linking.openSettings()}>
            <Typography.Paragraph>
              {t(
                isAndroid
                  ? "mobile.settings.notifications.openSettingsAndroid"
                  : "mobile.settings.notifications.openSettings",
              )}
            </Typography.Paragraph>
          </SettingsRow>
        ) : null}
        <SettingsRow>
          <SettingsSwitch
            value={preference.preview}
            disabled={busy || !preference.enabled}
            label={t("mobile.settings.notifications.preview")}
            dark={dark}
            onValueChange={(preview) => save({ preview })}
          />
        </SettingsRow>
        <SettingsRow>
          <SettingsSwitch
            value={preference.threadReplies}
            disabled={busy || !preference.enabled}
            label={t("mobile.settings.notifications.threadReplies")}
            dark={dark}
            onValueChange={(threadReplies) => save({ threadReplies })}
          />
        </SettingsRow>
      </SettingsSection>
      {isAndroid ? null : (
        <SettingsSection
          title={t("mobile.settings.liveActivities.title")}
          footer={liveActivitiesError ?? `${t("mobile.settings.liveActivities.footer")}\n\n${t("mobile.settings.liveActivities.modeFooter")}`}
        >
          <SettingsRow
            trailing={
              <SettingsPicker
                value={liveActivities.mode}
                options={LIVE_ACTIVITY_MODES.map((mode) => ({ value: mode, label: modeLabels[mode] }))}
                enabled={liveActivities.ready && !liveActivities.saving}
                dark={dark}
                label={t("mobile.settings.liveActivities.mode")}
                onChange={(mode) => {
                  void haptics.selection();
                  saveLiveActivities(mode, mode === "server" ? (pickedServer?.id ?? null) : liveActivities.serverId);
                }}
              />
            }
          >
            <Typography.Paragraph>{t("mobile.settings.liveActivities.mode")}</Typography.Paragraph>
          </SettingsRow>
          {liveActivities.mode === "server" && servers.length > 0 ? (
            <SettingsRow
              trailing={
                <SettingsPicker
                  value={pickedServer?.id ?? ""}
                  options={servers.map((server) => ({ value: server.id, label: server.name }))}
                  enabled={liveActivities.ready && !liveActivities.saving}
                  dark={dark}
                  label={t("mobile.settings.liveActivities.server")}
                  onChange={(serverId) => {
                    void haptics.selection();
                    saveLiveActivities("server", serverId);
                  }}
                />
              }
            >
              <Typography.Paragraph>{t("mobile.settings.liveActivities.server")}</Typography.Paragraph>
            </SettingsRow>
          ) : null}
          {liveActivitiesError ? (
            <SettingsRow
              disabled={liveActivities.saving}
              disclosure={false}
              onPress={() => saveLiveActivities(liveActivities.mode, liveActivities.serverId)}
            >
              <Typography.Paragraph>{t("mobile.settings.liveActivities.retry")}</Typography.Paragraph>
            </SettingsRow>
          ) : null}
        </SettingsSection>
      )}
      <SettingsSection
        title={t("mobile.settings.notifications.sound")}
        footer={t(
          isAndroid ? "mobile.settings.notifications.soundFooterAndroid" : "mobile.settings.notifications.soundFooter",
        )}
      >
        <SettingsRow>
          <SettingsSwitch
            value={preference.playSound}
            disabled={!soundAvailable}
            label={t("mobile.settings.notifications.playSound")}
            dark={dark}
            onValueChange={(playSound) => save({ playSound })}
          />
        </SettingsRow>
        <SettingsRow
          trailing={
            <SettingsPicker
              value={preference.sound}
              options={[
                { value: "codebot", label: t("mobile.settings.notifications.sound.codebot") },
                { value: "warm", label: t("mobile.settings.notifications.sound.warm") },
                { value: "mech", label: t("mobile.settings.notifications.sound.mech") },
                { value: "bubble", label: t("mobile.settings.notifications.sound.bubble") },
                { value: "press", label: t("mobile.settings.notifications.sound.press") },
                {
                  value: "default",
                  label: t(
                    isAndroid
                      ? "mobile.settings.notifications.sound.defaultAndroid"
                      : "mobile.settings.notifications.sound.default",
                  ),
                },
              ]}
              enabled={soundAvailable && preference.playSound}
              dark={dark}
              label={t("mobile.settings.notifications.sound")}
              onChange={(sound) => {
                void haptics.selection();
                save({ sound });
                void pushNotificationsNative?.previewSound(sound).catch(() => undefined);
              }}
            />
          }
        >
          <Typography.Paragraph>{t("mobile.settings.notifications.sound")}</Typography.Paragraph>
        </SettingsRow>
      </SettingsSection>
    </SettingsContent>
  );
}
