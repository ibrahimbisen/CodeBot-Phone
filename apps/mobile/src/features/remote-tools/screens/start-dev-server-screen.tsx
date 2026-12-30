import { DEV_SERVER_LIMITS } from "@codebot/contracts/ipc";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { Typography } from "heroui-native";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { useUniwind } from "uniwind";
import { useSidebarProjects } from "@/features/agents/components/use-agent-child-items";
import { SettingsRow, SettingsSection } from "@/features/settings/components/settings-content";
import { SettingsSwitch } from "@/features/settings/components/settings-controls";
import { SheetCloseAction } from "@/shared/components/sheet-close-action";
import { SheetFormField } from "@/shared/components/sheet-form-field";
import { SheetSaveAction } from "@/shared/components/sheet-save-action";
import { SheetScrollView } from "@/shared/components/sheet-scroll-view";
import { haptics } from "@/shared/lib/haptics";
import { useText } from "@/shared/lib/text";
import { useDiscardGuard } from "@/shared/lib/use-discard-guard";
import { withDevServerScript } from "../model/dev-servers";
import { hostFailureText } from "../model/terminal-status";
import { useDevServers, useSavedScripts } from "../model/use-dev-servers";

const FOLDER_PAUSE_MS = 700;

export function StartDevServerScreen() {
  const { t } = useText();
  const { theme } = useUniwind();
  const params = useLocalSearchParams<{ serverId: string; folder?: string }>();
  const { serverId } = params;
  const { access, connected, calls, changed } = useDevServers(serverId);
  const projects = useSidebarProjects(serverId, connected).filter((project) => project.folder);
  const [folder, setFolder] = useState(params.folder ?? "");
  const [command, setCommand] = useState("");
  const [name, setName] = useState("");
  const [keep, setKeep] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The command that runs now. The screen stays open only when it was not saved. */
  const [startedCommand, setStartedCommand] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);
  const pending = useRef(false);
  const cwd = folder.trim();
  // The saved commands load for a typed path only when the typing stops.
  const [chosen, setChosen] = useState(params.folder ?? "");
  useEffect(() => {
    const timer = setTimeout(() => setChosen(cwd), FOLDER_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [cwd]);
  const saved = useSavedScripts(serverId, chosen, connected && access === "allowed");
  const scripts = (saved.data?.scripts ?? []).filter((script) => script.runAs === "server");
  const dirty = command.trim() !== "" && command.trim() !== startedCommand;
  useDiscardGuard(!finished && (dirty || starting), { busy: () => pending.current });
  useEffect(() => {
    if (finished) router.back();
  }, [finished]);

  const start = async (input: { command: string; name?: string; scriptId?: string }, save: boolean) => {
    if (pending.current || !cwd) return;
    pending.current = true;
    setStarting(true);
    setError(null);
    let started = false;
    try {
      changed(await calls().start({ cwd, ...input }));
      started = true;
      if (save) {
        const next = withDevServerScript(await calls().scripts(cwd), name.trim(), input.command);
        if (next) await calls().saveScripts(cwd, next);
      }
      void haptics.notification("success");
      setFinished(true);
    } catch (failure) {
      void haptics.notification("error");
      if (started) {
        setStartedCommand(input.command);
        setError(t("mobile.remoteTools.start.keepFailed"));
      } else {
        setError(
          hostFailureText(failure, t, {
            offline: t("mobile.remoteTools.devServers.offline"),
            failed: t("mobile.remoteTools.start.failed"),
          }),
        );
      }
    } finally {
      pending.current = false;
      setStarting(false);
    }
  };
  const startOwn = () => void start({ command: command.trim(), ...(name.trim() ? { name: name.trim() } : {}) }, keep);
  const chooseFolder = (next: string) => {
    setFolder(next);
    setChosen(next.trim());
  };

  return (
    <SheetScrollView
      className="bg-sheet"
      contentContainerClassName="gap-5 px-5 pb-safe-offset-5 pt-5"
      keyboardDismissMode="interactive"
      keyboardShouldPersistTaps="handled"
    >
      <Stack.Screen options={{ title: t("mobile.remoteTools.start.title") }} />
      <SheetCloseAction
        disabled={starting}
        onPress={() => {
          void haptics.impact("soft");
          router.back();
        }}
      />
      <SheetSaveAction
        dirty={dirty && !finished}
        canSave={connected && access === "allowed" && cwd !== ""}
        pending={starting}
        label={t("mobile.remoteTools.start.run")}
        pendingLabel={t("mobile.remoteTools.start.running")}
        onSave={startOwn}
      />
      {error ? (
        <Typography.Paragraph accessibilityRole="alert" className="text-danger-text">
          {error}
        </Typography.Paragraph>
      ) : null}
      {!connected || access !== "allowed" ? (
        <Typography.Paragraph className="text-muted">
          {access === "forbidden"
            ? t("mobile.remoteTools.forbidden")
            : t(connected ? "mobile.remoteTools.devServers.unsupported" : "mobile.remoteTools.devServers.offline")}
        </Typography.Paragraph>
      ) : null}
      <SheetFormField
        label={t("mobile.remoteTools.start.folder")}
        value={folder}
        hint={t("mobile.remoteTools.start.folderHint")}
        onChangeText={setFolder}
        editable={!starting}
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={DEV_SERVER_LIMITS.path}
      />
      {!params.folder && projects.length > 0 ? (
        <SettingsSection title={t("mobile.remoteTools.start.projects")}>
          {projects.map((project) => (
            <SettingsRow
              key={project.id}
              checked={project.folder === cwd}
              disclosure={false}
              supportingText={project.folder}
              onPress={() => chooseFolder(project.folder ?? "")}
            >
              <Typography.Paragraph numberOfLines={1}>{project.name}</Typography.Paragraph>
            </SettingsRow>
          ))}
        </SettingsSection>
      ) : null}
      {scripts.length > 0 ? (
        <SettingsSection title={t("mobile.remoteTools.start.saved")}>
          {scripts.map((script) => (
            <SettingsRow
              key={script.id}
              disabled={starting || !connected || chosen !== cwd}
              supportingText={script.command}
              disclosure={false}
              onPress={() => void start({ command: script.command, name: script.name, scriptId: script.id }, false)}
            >
              <Typography.Paragraph numberOfLines={1}>{script.name}</Typography.Paragraph>
            </SettingsRow>
          ))}
        </SettingsSection>
      ) : null}
      {saved.isError ? (
        <Typography.Paragraph className="text-muted">{t("mobile.remoteTools.start.savedFailed")}</Typography.Paragraph>
      ) : null}
      <View className="gap-5">
        <SheetFormField
          label={t("mobile.remoteTools.start.command")}
          value={command}
          hint={t("mobile.remoteTools.start.commandHint")}
          onChangeText={setCommand}
          editable={!starting}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={DEV_SERVER_LIMITS.command}
        />
        <SheetFormField
          label={t("mobile.remoteTools.start.name")}
          value={name}
          hint={t("mobile.remoteTools.start.nameHint")}
          onChangeText={setName}
          editable={!starting}
          maxLength={DEV_SERVER_LIMITS.scriptName}
        />
        <SettingsSwitch
          label={t("mobile.remoteTools.start.keep")}
          value={keep}
          dark={theme === "dark"}
          disabled={starting}
          onValueChange={setKeep}
        />
      </View>
    </SheetScrollView>
  );
}
