import * as Clipboard from "expo-clipboard";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { Button, Typography } from "heroui-native";
import { useThemeColor } from "heroui-native/hooks";
import ArrowDownToLine from "lucide-react-native/icons/arrow-down-to-line";
import ArrowLeft from "lucide-react-native/icons/arrow-left";
import Copy from "lucide-react-native/icons/copy";
import Ellipsis from "lucide-react-native/icons/ellipsis";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Alert, TextInput, type TextInputInstance, type TextInputKeyPressEvent, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useUniwind } from "uniwind";
import { ChatGlassIconButton } from "@/features/chat/components/chat-glass-icon-button";
import { remoteViewerProxyNative } from "@/features/remote-desktop/model/remote-viewer-proxy-native";
import { useMobileWorkspaceSelector } from "@/features/workspace/context/mobile-workspace-context";
import { type MenuAction, MenuView } from "@/shared/components/menu-view";
import { toolbarMenuItems } from "@/shared/components/toolbar-menu-items";
import { expoGoDomOptions } from "@/shared/lib/expo-go-dom";
import { haptics } from "@/shared/lib/haptics";
import { NATIVE_BAR_HEIGHT } from "@/shared/lib/native-bar";
import { isIOS } from "@/shared/lib/platform";
import { useText } from "@/shared/lib/text";
import { MIRROR_IN_RTL } from "@/shared/lib/text-direction";
import { useAppActive } from "@/shared/lib/use-app-active";
import { useLiquidGlass } from "@/shared/lib/use-liquid-glass";
import { TERMINAL_KEY_HEIGHT, TerminalKeyBar } from "../components/terminal-key-bar";
import TerminalDomView, { type TerminalViewHandle } from "../components/terminal-view.dom";
import { folderName } from "../model/folder-name";
import { TerminalKeyboard } from "../model/terminal-keyboard";
import type { TerminalView } from "../model/terminal-session";
import { terminalSessions } from "../model/terminal-sessions";
import { terminalStatus } from "../model/terminal-status";
import type { TerminalSize } from "../model/terminal-stream";
import { changeTerminalTextSize, TERMINAL_TEXT_SIZE, useTerminalTextSize } from "../model/terminal-text-size";
import { useRemoteToolsAccess } from "../model/use-remote-tools-access";
import { useScreenReader } from "../model/use-screen-reader";
import { useTerminalVisit } from "../model/use-terminal-visit";

const CONTROL_SIZE = 48;
const SPACE = 8;
const TITLE_HEIGHT = isIOS ? NATIVE_BAR_HEIGHT : CONTROL_SIZE;
const TITLE_MAX_WIDTH = 220;
const FIELD_MAX_LENGTH = 256;
const PASTE_MAX_LENGTH = 256 * 1024;
const NOTICE_MS = 2_200;

export function TerminalScreen() {
  const { t } = useText();
  const insets = useSafeAreaInsets();
  const liquidGlass = useLiquidGlass();
  const { theme } = useUniwind();
  const appearance = theme === "dark" ? "dark" : "light";
  const [foreground, background, control] = useThemeColor(["foreground", "background", "default"]);
  const iconColor = String(foreground);
  const { serverId, cwd } = useLocalSearchParams<{ serverId: string; cwd?: string }>();
  const server = useMobileWorkspaceSelector((workspace) => workspace.servers.find((item) => item.id === serverId));
  const {
    connected,
    terminals: { access },
  } = useRemoteToolsAccess(serverId);
  const { session, state, problem, retry, openNew, show } = useTerminalVisit(
    serverId,
    cwd || null,
    connected && access === "allowed",
  );
  const open = useSyncExternalStore(terminalSessions.subscribe, terminalSessions.all, terminalSessions.all).filter(
    (item) => item.serverId === serverId,
  );
  const covered = !useAppActive();
  const screenReader = useScreenReader();
  const fontSize = useTerminalTextSize((size) => size.value);
  const running = state?.link === "connected";

  const page = useRef<TerminalViewHandle>(null);
  const [pageKey, setPageKey] = useState(0);
  const [readyPages, setReadyPages] = useState(0);
  const [size, setSize] = useState<TerminalSize | null>(null);
  const [atEnd, setAtEnd] = useState(true);
  const [selected, setSelected] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const field = useRef<TextInputInstance>(null);
  const typed = useRef("");
  const [keyboardShown, setKeyboardShown] = useState(false);

  const send = useRef<(data: string) => boolean>(() => false);
  send.current = (data) => {
    if (session?.write(data)) {
      if (!atEnd) page.current?.scrollToEnd();
      return true;
    }
    void haptics.notification("warning");
    setNotice(
      t(session?.inputTooLong ? "mobile.remoteTools.terminal.pasteTooLong" : "mobile.remoteTools.terminal.notSent"),
    );
    return false;
  };
  const [keyboard] = useState(() => new TerminalKeyboard((data) => send.current(data)));

  const clearField = () => {
    field.current?.clear();
    typed.current = "";
  };

  useEffect(() => {
    if (!session || readyPages === 0) return;
    const view: TerminalView = {
      replay: (text) => page.current?.replay(text),
      write: (data, kept) => page.current?.write(data, kept),
    };
    session.show(view);
    setSelected("");
    setAtEnd(true);
    return () => session.hide(view);
  }, [session, readyPages]);
  useEffect(() => {
    if (session && size) void session.start(size);
  }, [session, size]);
  // Ctrl and Alt release when the terminal changes, when the app leaves, and when this screen closes.
  // biome-ignore lint/correctness/useExhaustiveDependencies: each change of these values releases the keys
  useEffect(() => keyboard.release, [keyboard, session, covered]);
  useEffect(() => {
    if (state?.end) field.current?.blur();
  }, [state?.end]);
  useEffect(() => {
    // Android: the picture of the app in the app switcher is a file. It must not show the terminal.
    void remoteViewerProxyNative?.setSecure(true).catch(() => undefined);
    return () => void remoteViewerProxyNative?.setSecure(false).catch(() => undefined);
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  const reloadPage = () => {
    setReadyPages(0);
    setPageKey((value) => value + 1);
  };
  const toggleKeyboard = () => {
    if (keyboardShown) field.current?.blur();
    else field.current?.focus();
  };
  const copy = (text: string) => {
    if (!text) return;
    void Clipboard.setStringAsync(text).then(() => {
      void haptics.notification("success");
      setNotice(t("common.copied"));
    });
  };
  const paste = async () => {
    const text = await Clipboard.getStringAsync().catch(() => null);
    if (text === null) return setNotice(t("mobile.remoteTools.terminal.pasteFailed"));
    if (text === "") return setNotice(t("mobile.remoteTools.terminal.clipboardEmpty"));
    if (text.length > PASTE_MAX_LENGTH) return setNotice(t("mobile.remoteTools.terminal.pasteTooLong"));
    clearField();
    if (keyboard.paste(text)) void haptics.notification("success");
  };
  const goBack = () => {
    void haptics.impact("soft");
    router.back();
  };
  const closeTerminal = () => {
    if (!session) return;
    const close = () => {
      void terminalSessions.close(session);
      router.back();
    };
    if (state?.end || session.empty) return close();
    Alert.alert(t("mobile.remoteTools.terminal.closeTitle"), t("mobile.remoteTools.terminal.closeBody"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("mobile.remoteTools.terminal.close"), style: "destructive", onPress: close },
    ]);
  };

  const status = terminalStatus({ access, connected, problem, state }, t);
  const folder = state?.terminal?.cwd ?? session?.cwd ?? cwd ?? "";
  const homeFolder = t("mobile.remoteTools.terminal.homeFolder");
  const options: MenuAction[] = [
    {
      id: "paste",
      title: t("mobile.remoteTools.terminal.paste"),
      image: "doc.on.clipboard",
      attributes: { disabled: !running },
    },
    {
      id: "copy",
      title: t("mobile.remoteTools.terminal.copyScreen"),
      image: "doc.on.doc",
      attributes: { disabled: !state?.terminal },
    },
    {
      id: "size",
      title: t("mobile.remoteTools.terminal.textSize"),
      image: "text.word.spacing",
      subactions: [
        {
          id: "larger",
          title: t("mobile.remoteTools.terminal.larger"),
          attributes: { disabled: fontSize >= TERMINAL_TEXT_SIZE.largest },
        },
        {
          id: "smaller",
          title: t("mobile.remoteTools.terminal.smaller"),
          attributes: { disabled: fontSize <= TERMINAL_TEXT_SIZE.smallest },
        },
      ],
    },
    {
      id: "new",
      title: t("mobile.remoteTools.terminal.new"),
      image: "plus",
      attributes: { disabled: !connected || access !== "allowed" },
    },
    ...(open.length > 1
      ? [
          {
            id: "terminals",
            title: t("mobile.remoteTools.terminal.openTerminals"),
            image: "list.bullet",
            subactions: open.map(
              (item, index): MenuAction => ({
                id: `show:${item.key}`,
                title: t("mobile.remoteTools.terminal.listItem", {
                  number: index + 1,
                  folder: folderName(item.state().terminal?.cwd ?? item.cwd) || homeFolder,
                }),
                state: item === session ? "on" : "off",
              }),
            ),
          } satisfies MenuAction,
        ]
      : []),
    {
      id: "close",
      title: t("mobile.remoteTools.terminal.close"),
      image: "xmark",
      attributes: { destructive: true, disabled: !session },
    },
  ];
  const runOption = (id: string) => {
    void haptics.selection();
    if (id === "paste") void paste();
    else if (id === "copy") page.current?.copyScreen();
    else if (id === "larger") changeTerminalTextSize(1);
    else if (id === "smaller") changeTerminalTextSize(-1);
    else if (id === "new") openNew();
    else if (id === "close") closeTerminal();
    else if (id.startsWith("show:")) {
      const next = open.find((item) => `show:${item.key}` === id);
      if (next) show(next);
    }
  };

  const titleView = (
    <View className="min-w-0 shrink justify-center" accessibilityRole="header" style={{ height: TITLE_HEIGHT }}>
      <Typography.Paragraph className="min-w-0 shrink" weight="semibold" numberOfLines={1}>
        {folderName(folder) || t("mobile.remoteTools.terminal.title")}
      </Typography.Paragraph>
      <Typography.Paragraph type="body-xs" className="text-muted" numberOfLines={1}>
        {server?.name ?? ""}
      </Typography.Paragraph>
    </View>
  );
  const statusView = status ? (
    <View
      className={
        status.place === "cover"
          ? "absolute inset-0 items-center justify-center gap-4 bg-background px-8"
          : "flex-row items-center gap-3 bg-control px-4 py-2"
      }
      style={status.place === "line" ? { paddingLeft: insets.left + 16, paddingRight: insets.right + 16 } : undefined}
    >
      <Typography.Paragraph
        accessibilityLiveRegion="polite"
        align={status.place === "cover" ? "center" : undefined}
        type="body-sm"
        className={status.place === "cover" ? "text-muted" : "min-w-0 flex-1"}
      >
        {status.text}
      </Typography.Paragraph>
      {status.action ? (
        <Button
          size="sm"
          variant="secondary"
          onPress={() => {
            void haptics.impact("soft");
            if (status.action === "retry") retry();
            else openNew();
          }}
        >
          <Button.Label>
            {status.action === "retry" ? t("common.retry") : t("mobile.remoteTools.terminal.new")}
          </Button.Label>
        </Button>
      ) : null}
    </View>
  ) : null;

  return (
    <View className="flex-1 bg-background">
      {isIOS ? (
        <>
          <Stack.Toolbar placement="left">
            <Stack.Toolbar.Button icon="chevron.backward" accessibilityLabel={t("common.back")} onPress={goBack} />
            <Stack.Toolbar.View hidesSharedBackground>
              <View className="flex-row items-center" style={{ height: NATIVE_BAR_HEIGHT, maxWidth: TITLE_MAX_WIDTH }}>
                {titleView}
              </View>
            </Stack.Toolbar.View>
          </Stack.Toolbar>
          <Stack.Toolbar placement="right">
            <Stack.Toolbar.Menu icon="ellipsis" accessibilityLabel={t("mobile.remoteTools.terminal.options")}>
              {toolbarMenuItems(options, runOption)}
            </Stack.Toolbar.Menu>
          </Stack.Toolbar>
          <View style={{ height: insets.top + NATIVE_BAR_HEIGHT + SPACE }} />
        </>
      ) : (
        <View
          className="flex-row items-center gap-3"
          style={{
            paddingTop: insets.top + SPACE,
            paddingBottom: SPACE,
            paddingLeft: insets.left + 16,
            paddingRight: insets.right + 16,
          }}
        >
          <ChatGlassIconButton
            accessibilityLabel={t("common.back")}
            fallbackBackground={control}
            liquidGlassAvailable={liquidGlass}
            onPress={goBack}
          >
            <ArrowLeft color={iconColor} size={24} strokeWidth={2} style={MIRROR_IN_RTL} />
          </ChatGlassIconButton>
          <View className="min-w-0 flex-1">{titleView}</View>
          <MenuView
            actions={options}
            onPressAction={({ nativeEvent }) => runOption(nativeEvent.event)}
            style={{ height: CONTROL_SIZE, width: CONTROL_SIZE }}
          >
            <View
              accessible
              accessibilityRole="button"
              accessibilityLabel={t("mobile.remoteTools.terminal.options")}
              className="flex-1 items-center justify-center rounded-full bg-control"
            >
              <Ellipsis color={iconColor} size={24} strokeWidth={2} />
            </View>
          </MenuView>
        </View>
      )}

      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        {status?.place === "line" ? statusView : null}
        <View style={{ flex: 1, marginLeft: insets.left, marginRight: insets.right }}>
          <TerminalDomView
            key={pageKey}
            ref={page}
            appearance={appearance}
            background={String(background)}
            foreground={iconColor}
            fontSize={fontSize}
            label={t("mobile.remoteTools.terminal.view", { name: server?.name ?? "" })}
            screenReader={screenReader}
            onReady={async () => setReadyPages((value) => value + 1)}
            onSize={async (cols, rows) => setSize({ cols, rows })}
            onReply={async (data) => {
              session?.write(data);
            }}
            onShown={async (length) => session?.shown(length)}
            onModes={async (modes) => {
              keyboard.modes = modes;
            }}
            onTap={async () => {
              if (running) field.current?.focus();
            }}
            onSelect={async (text) => {
              if (text) void haptics.longPress();
              setSelected(text);
            }}
            onScreenText={async (text) => copy(text)}
            onAtEnd={async (value) => setAtEnd(value)}
            dom={{
              ...expoGoDomOptions,
              bounces: false,
              scrollEnabled: false,
              overScrollMode: "never",
              style: { flex: 1, backgroundColor: "transparent" },
              containerStyle: { flex: 1 },
              onContentProcessDidTerminate: reloadPage,
              onRenderProcessGone: reloadPage,
            }}
          />
          {status?.place === "cover" ? statusView : null}
          <View
            pointerEvents="box-none"
            className="absolute inset-x-0 bottom-2 flex-row items-center justify-end gap-2 px-3"
          >
            {notice ? (
              <View
                pointerEvents="none"
                accessibilityLiveRegion="polite"
                className="mx-auto min-w-0 shrink rounded-full bg-control px-4 py-2"
              >
                <Typography.Paragraph type="body-sm">{notice}</Typography.Paragraph>
              </View>
            ) : null}
            {selected ? (
              <ChatGlassIconButton
                accessibilityLabel={t("mobile.remoteTools.terminal.copySelection")}
                fallbackBackground={control}
                liquidGlassAvailable={liquidGlass}
                onPress={() => {
                  copy(selected);
                  setSelected("");
                  page.current?.clearSelection();
                }}
              >
                <Copy color={iconColor} size={20} strokeWidth={2} />
              </ChatGlassIconButton>
            ) : null}
            {atEnd ? null : (
              <ChatGlassIconButton
                accessibilityLabel={t("mobile.remoteTools.terminal.toEnd")}
                fallbackBackground={control}
                liquidGlassAvailable={liquidGlass}
                onPress={() => page.current?.scrollToEnd()}
              >
                <ArrowDownToLine color={iconColor} size={20} strokeWidth={2} />
              </ChatGlassIconButton>
            )}
          </View>
        </View>
        <View style={{ paddingTop: SPACE, paddingBottom: keyboardShown ? SPACE : insets.bottom + SPACE }}>
          {state?.terminal && !state.end ? (
            <TerminalKeyBar
              keyboard={keyboard}
              keyboardShown={keyboardShown}
              disabled={!running}
              onKeyboard={toggleKeyboard}
              onPressed={clearField}
            />
          ) : (
            <View style={{ height: TERMINAL_KEY_HEIGHT }} />
          )}
        </View>
      </KeyboardAvoidingView>

      {covered ? <View pointerEvents="none" className="absolute inset-0 z-30 bg-background" /> : null}

      <TextInput
        ref={field}
        accessibilityLabel={t("mobile.remoteTools.terminal.field")}
        autoCapitalize="none"
        autoComplete="off"
        autoCorrect={false}
        caretHidden
        contextMenuHidden
        importantForAutofill="no"
        keyboardAppearance={appearance}
        multiline
        smartInsertDelete={false}
        spellCheck={false}
        textContentType="none"
        style={{ position: "absolute", left: -100, top: 0, width: 1, height: 1, opacity: 0 }}
        onFocus={() => setKeyboardShown(true)}
        onBlur={() => {
          setKeyboardShown(false);
          keyboard.release();
          clearField();
        }}
        onChangeText={(text) => {
          const { ctrl, alt } = keyboard.modifiers();
          const sent = keyboard.change(typed.current, text);
          typed.current = text;
          if (!sent || ctrl || alt || text.endsWith("\n") || text.length > FIELD_MAX_LENGTH) clearField();
        }}
        onKeyPress={(event: TextInputKeyPressEvent) => {
          if (event.nativeEvent.key === "Backspace" && typed.current === "") keyboard.key("backspace");
        }}
      />
    </View>
  );
}
