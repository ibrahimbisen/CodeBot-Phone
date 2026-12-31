import type { DevServer } from "@codebot/contracts/ipc";
import { router, useLocalSearchParams } from "expo-router";
import { Button, Typography } from "heroui-native";
import { useRef, useState } from "react";
import { Alert, View } from "react-native";
import { SettingsNote, SettingsRow, SettingsSection } from "@/features/settings/components/settings-content";
import { LargeTitleScrollView } from "@/shared/components/large-title";
import { SheetFormField } from "@/shared/components/sheet-form-field";
import { copyWithHaptic } from "@/shared/lib/clipboard";
import { haptics } from "@/shared/lib/haptics";
import { useText } from "@/shared/lib/text";
import { DevServerDot } from "../components/dev-server-status";
import type { DevServerCalls } from "../model/dev-server-calls";
import { devServerStatusKey, isDevServerActive, plainOutput } from "../model/dev-servers";
import { hostFailureText } from "../model/terminal-status";
import { useDevServerOutput, useDevServers } from "../model/use-dev-servers";
import { useOpenDevServer } from "../model/use-open-dev-server";

const OUTPUT_SHOWN = 12_000;

export function DevServerScreen() {
  const { t } = useText();
  const { serverId, id, agentId } = useLocalSearchParams<{ serverId: string; id: string; agentId?: string }>();
  const { access, connected, watching, calls, list, changed, removed } = useDevServers(serverId);
  const page = useOpenDevServer(serverId, agentId);
  const server = list.data?.find((item) => item.id === id);
  const active = server !== undefined && isDevServerActive(server);
  const output = useDevServerOutput(serverId, id, watching && server !== undefined, active);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);

  const texts = (failed: string) => ({ offline: t("mobile.remoteTools.devServers.offline"), failed });
  const run = async (work: (calls: DevServerCalls) => Promise<DevServer | null>, failed: string) => {
    if (pending.current) return false;
    pending.current = true;
    setBusy(true);
    setError(null);
    try {
      const answer = await work(calls());
      if (answer) changed(answer);
      void haptics.notification("success");
      return true;
    } catch (failure) {
      void haptics.notification("error");
      setError(hostFailureText(failure, t, texts(failed)));
      return false;
    } finally {
      pending.current = false;
      setBusy(false);
      void list.refetch();
    }
  };
  const actionFailed = t("mobile.remoteTools.devServers.actionFailed");
  const remove = (item: DevServer) =>
    Alert.alert(
      t("mobile.remoteTools.devServers.removeTitle", { name: item.name }),
      t("mobile.remoteTools.devServers.removeBody"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("common.remove"),
          style: "destructive",
          onPress: () =>
            void run(async (current) => {
              await current.remove(item.id);
              removed(item.id);
              return null;
            }, actionFailed).then((done) => {
              if (done) router.back();
            }),
        },
      ],
    );

  if (!server) {
    const note =
      access === "forbidden"
        ? t("mobile.remoteTools.forbidden")
        : !connected
          ? t("mobile.remoteTools.devServers.offline")
          : access === "unsupported"
            ? t("mobile.remoteTools.devServers.unsupported")
            : list.isError
              ? hostFailureText(list.error, t, texts(t("mobile.remoteTools.devServers.failed")))
              : list.data
                ? t("mobile.remoteTools.devServers.gone")
                : t("common.loading");
    return (
      <LargeTitleScrollView title={t("mobile.remoteTools.devServers.title")} contentContainerClassName="px-4 pt-6">
        <Typography.Paragraph align="center" className="text-text-secondary">
          {note}
        </Typography.Paragraph>
      </LargeTitleScrollView>
    );
  }

  const text = plainOutput(output.data ?? "");
  const disabled = busy || !connected;
  return (
    <LargeTitleScrollView title={server.name} contentContainerClassName="gap-5 px-4 pt-3">
      <SettingsSection>
        <SettingsRow leading={<DevServerDot status={server.status} />}>
          <Typography.Paragraph>{t(devServerStatusKey(server.status))}</Typography.Paragraph>
        </SettingsRow>
        {!active && server.exitCode !== null ? (
          <SettingsRow value={String(server.exitCode)}>
            <Typography.Paragraph>{t("mobile.remoteTools.devServers.exitCode")}</Typography.Paragraph>
          </SettingsRow>
        ) : null}
        <SettingsRow supportingText={server.command}>
          <Typography.Paragraph>{t("mobile.remoteTools.devServers.command")}</Typography.Paragraph>
        </SettingsRow>
        <SettingsRow supportingText={server.cwd}>
          <Typography.Paragraph>{t("mobile.remoteTools.devServers.folder")}</Typography.Paragraph>
        </SettingsRow>
      </SettingsSection>

      {active ? (
        <SettingsSection footer={page.canOpen ? t("mobile.remoteTools.devServers.openHint") : undefined}>
          {!page.canOpen ? (
            <SettingsRow>
              <Typography.Paragraph className="text-grouped-secondary">
                {t("mobile.remoteTools.devServers.browserUnavailable")}
              </Typography.Paragraph>
            </SettingsRow>
          ) : server.ports.length === 0 ? (
            <SettingsRow>
              <Typography.Paragraph className="text-grouped-secondary">
                {t("mobile.remoteTools.devServers.noPort")}
              </Typography.Paragraph>
            </SettingsRow>
          ) : (
            server.ports.map((port) => (
              <SettingsRow
                key={port}
                disabled={disabled || page.opening !== null}
                onPress={() => void page.open(server, port)}
              >
                <Typography.Paragraph className="text-accent">
                  {page.opening
                    ? t("mobile.remoteTools.devServers.opening")
                    : t("mobile.remoteTools.devServers.openPort", { port })}
                </Typography.Paragraph>
              </SettingsRow>
            ))
          )}
        </SettingsSection>
      ) : null}
      {page.canOpen ? (
        <PagePath
          key={server.path ?? ""}
          saved={server.path ?? ""}
          disabled={disabled}
          onSave={(path) =>
            void run((current) => current.setPath(server.id, path), t("mobile.remoteTools.devServers.pageFailed"))
          }
        />
      ) : null}

      <SettingsSection>
        {active ? (
          <SettingsRow
            disabled={disabled}
            disclosure={false}
            onPress={() => void run((current) => current.stop(server.id), actionFailed)}
          >
            <Typography.Paragraph>{t("mobile.remoteTools.devServers.stop")}</Typography.Paragraph>
          </SettingsRow>
        ) : null}
        <SettingsRow
          disabled={disabled}
          disclosure={false}
          onPress={() => void run((current) => current.restart(server.id), actionFailed)}
        >
          <Typography.Paragraph>
            {t(active ? "mobile.remoteTools.devServers.restart" : "mobile.remoteTools.devServers.startAgain")}
          </Typography.Paragraph>
        </SettingsRow>
        <SettingsRow disabled={disabled} disclosure={false} onPress={() => remove(server)}>
          <Typography.Paragraph className="text-danger-text">
            {t("mobile.remoteTools.devServers.remove")}
          </Typography.Paragraph>
        </SettingsRow>
      </SettingsSection>
      {(error ?? page.error) ? (
        <Typography.Paragraph accessibilityRole="alert" className="px-4 text-danger-text">
          {error ?? page.error}
        </Typography.Paragraph>
      ) : null}

      <SettingsSection title={t("mobile.remoteTools.devServers.output")}>
        <View className="px-4 py-3">
          <Typography.Paragraph type="body-xs" selectable className="font-mono">
            {text.slice(-OUTPUT_SHOWN) ||
              (output.isError
                ? hostFailureText(output.error, t, texts(t("mobile.remoteTools.devServers.failed")))
                : output.data === undefined
                  ? t("common.loading")
                  : t("mobile.remoteTools.devServers.outputEmpty"))}
          </Typography.Paragraph>
        </View>
        {text ? (
          <SettingsRow disclosure={false} onPress={() => copyWithHaptic(text)}>
            <Typography.Paragraph className="text-accent">
              {t("mobile.remoteTools.devServers.outputCopy")}
            </Typography.Paragraph>
          </SettingsRow>
        ) : null}
      </SettingsSection>
      {connected ? null : <SettingsNote>{t("mobile.remoteTools.devServers.offline")}</SettingsNote>}
    </LargeTitleScrollView>
  );
}

function PagePath({ saved, disabled, onSave }: { saved: string; disabled: boolean; onSave: (path: string) => void }) {
  const { t } = useText();
  const [path, setPath] = useState(saved);
  const changed = path.trim() !== saved;
  return (
    <View className="gap-3">
      <SheetFormField
        label={t("mobile.remoteTools.devServers.page")}
        value={path}
        placeholder="/"
        hint={t("mobile.remoteTools.devServers.pageHint")}
        onChangeText={setPath}
        autoCapitalize="none"
        autoCorrect={false}
        inputMode="url"
        maxLength={2_000}
        returnKeyType="done"
        onSubmitEditing={() => {
          if (changed && !disabled) onSave(path.trim());
        }}
      />
      {changed ? (
        <Button size="sm" variant="secondary" isDisabled={disabled} onPress={() => onSave(path.trim())}>
          <Button.Label>{t("mobile.remoteTools.devServers.pageSave")}</Button.Label>
        </Button>
      ) : null}
    </View>
  );
}
