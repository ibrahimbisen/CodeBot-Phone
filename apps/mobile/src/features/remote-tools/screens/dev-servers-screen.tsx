import type { DevServer } from "@codebot/contracts/ipc";
import { router, useLocalSearchParams } from "expo-router";
import { Button, Typography } from "heroui-native";
import Folders from "lucide-react-native/icons/folders";
import Plus from "lucide-react-native/icons/plus";
import { View } from "react-native";
import { useCSSVariable } from "uniwind";
import { SettingsRow, SettingsSection } from "@/features/settings/components/settings-content";
import { useMobileWorkspaceSelector } from "@/features/workspace/context/mobile-workspace-context";
import { LargeTitleScrollView } from "@/shared/components/large-title";
import { useText } from "@/shared/lib/text";
import { DevServerDot } from "../components/dev-server-status";
import { devServerStatusKey, devServersFor, isDevServerActive } from "../model/dev-servers";
import { folderName } from "../model/folder-name";
import { hostFailureText } from "../model/terminal-status";
import { useDevServers } from "../model/use-dev-servers";
import { useOpenDevServer } from "../model/use-open-dev-server";

export function DevServersScreen() {
  const { t } = useText();
  const { serverId, folder, agentId } = useLocalSearchParams<{
    serverId: string;
    folder?: string;
    agentId?: string;
  }>();
  const accent = String(useCSSVariable("--codebot-accent"));
  const serverName = useMobileWorkspaceSelector(
    (workspace) => workspace.servers.find((server) => server.id === serverId)?.name,
  );
  const { access, connected, list } = useDevServers(serverId);
  const page = useOpenDevServer(serverId, agentId);
  const servers = devServersFor(list.data ?? [], { folder, agentId });
  const narrowed = Boolean(folder || agentId);

  const note =
    access === "forbidden"
      ? t("mobile.remoteTools.forbidden")
      : !connected
        ? t("mobile.remoteTools.devServers.offline")
        : access === "unsupported"
          ? t("mobile.remoteTools.devServers.unsupported")
          : list.isError
            ? hostFailureText(list.error, t, {
                offline: t("mobile.remoteTools.devServers.offline"),
                failed: t("mobile.remoteTools.devServers.failed"),
              })
            : !list.data
              ? t("common.loading")
              : servers.length === 0
                ? t("mobile.remoteTools.devServers.empty")
                : null;

  const row = (server: DevServer) => {
    const port = server.ports[0];
    const opens = page.canOpen && isDevServerActive(server) && port !== undefined;
    const state = t(devServerStatusKey(server.status));
    const details = [
      state,
      ...server.ports.map((value) => t("mobile.remoteTools.devServers.port", { port: value })),
      ...(narrowed ? [] : [folderName(server.cwd)]),
    ].join(" · ");
    return (
      <SettingsRow
        key={server.id}
        leading={<DevServerDot status={server.status} />}
        supportingText={details}
        accessibilityLabel={`${server.name}. ${details}`}
        accessibilityActions={opens ? [{ name: "open", label: t("common.open") }] : undefined}
        onAccessibilityAction={({ nativeEvent }) => {
          if (nativeEvent.actionName === "open" && port !== undefined) void page.open(server, port);
        }}
        onPress={() =>
          router.push({
            pathname: "/server-dev-server",
            params: { serverId, id: server.id, ...(agentId ? { agentId } : {}) },
          })
        }
        trailing={
          opens ? (
            <Button
              size="sm"
              variant="secondary"
              isDisabled={page.opening !== null}
              onPress={() => void page.open(server, port)}
            >
              <Button.Label>
                {page.opening === server.id ? t("mobile.remoteTools.devServers.opening") : t("common.open")}
              </Button.Label>
            </Button>
          ) : undefined
        }
      >
        <Typography.Paragraph numberOfLines={1}>{server.name}</Typography.Paragraph>
      </SettingsRow>
    );
  };

  return (
    <LargeTitleScrollView
      title={t("mobile.remoteTools.devServers.title")}
      caption={folder ? `${folderName(folder)} · ${serverName ?? ""}` : serverName}
      contentContainerClassName="gap-5 px-4 pt-3"
    >
      {access === "allowed" && connected ? (
        <SettingsSection>
          <SettingsRow
            leading={<Plus size={20} color={accent} strokeWidth={1.8} />}
            onPress={() =>
              router.push({ pathname: "/start-dev-server", params: { serverId, ...(folder ? { folder } : {}) } })
            }
          >
            <Typography.Paragraph>{t("mobile.remoteTools.devServers.start")}</Typography.Paragraph>
          </SettingsRow>
          {narrowed ? (
            <SettingsRow
              leading={<Folders size={20} color={accent} strokeWidth={1.8} />}
              onPress={() => router.push({ pathname: "/server-dev-servers", params: { serverId } })}
            >
              <Typography.Paragraph>{t("mobile.remoteTools.devServers.allFolders")}</Typography.Paragraph>
            </SettingsRow>
          ) : null}
        </SettingsSection>
      ) : null}
      {servers.length > 0 ? (
        <SettingsSection footer={page.canOpen ? t("mobile.remoteTools.devServers.openHint") : undefined}>
          {servers.map(row)}
        </SettingsSection>
      ) : null}
      {page.error ? (
        <Typography.Paragraph accessibilityRole="alert" className="px-4 text-danger-text">
          {page.error}
        </Typography.Paragraph>
      ) : null}
      {note ? (
        <View className="items-center gap-3 py-6">
          <Typography.Paragraph align="center" className="text-text-secondary">
            {note}
          </Typography.Paragraph>
          {list.isError && connected && access === "allowed" ? (
            <Button size="sm" variant="secondary" onPress={() => void list.refetch()}>
              <Button.Label>{t("common.retry")}</Button.Label>
            </Button>
          ) : null}
        </View>
      ) : null}
    </LargeTitleScrollView>
  );
}
