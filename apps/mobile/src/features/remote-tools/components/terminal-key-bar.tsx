import { Typography } from "heroui-native";
import { useThemeColor } from "heroui-native/hooks";
import type { LucideIcon } from "lucide-react-native";
import ArrowDown from "lucide-react-native/icons/arrow-down";
import ArrowLeft from "lucide-react-native/icons/arrow-left";
import ArrowRight from "lucide-react-native/icons/arrow-right";
import ArrowUp from "lucide-react-native/icons/arrow-up";
import Keyboard from "lucide-react-native/icons/keyboard";
import KeyboardOff from "lucide-react-native/icons/keyboard-off";
import { useSyncExternalStore } from "react";
import { ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ChatGlassButton } from "@/features/chat/components/chat-glass-icon-button";
import { haptics } from "@/shared/lib/haptics";
import { useText } from "@/shared/lib/text";
import { useLiquidGlass } from "@/shared/lib/use-liquid-glass";
import { TERMINAL_SIGNS, terminalSignKey } from "../model/terminal-key-rows";
import type { TerminalKeyboard } from "../model/terminal-keyboard";
import type { KeyModifiers, TerminalKey } from "../model/terminal-keys";

export const TERMINAL_KEY_HEIGHT = 40;
const SIGN_WIDTH = 40;
const ICON_WIDTH = 48;
const ICON_SIZE = 18;

export function TerminalKeyBar({
  keyboard,
  keyboardShown,
  disabled,
  onKeyboard,
  onPressed,
}: {
  keyboard: TerminalKeyboard;
  keyboardShown: boolean;
  disabled: boolean;
  onKeyboard: () => void;
  /** After each key: the text field must not change text from before the key. */
  onPressed: () => void;
}) {
  const { t } = useText();
  const insets = useSafeAreaInsets();
  const liquidGlass = useLiquidGlass();
  const [foreground, field, accent, accentForeground] = useThemeColor([
    "foreground",
    "default",
    "accent",
    "accent-foreground",
  ]);
  const held = useSyncExternalStore(keyboard.subscribe, keyboard.modifiers, keyboard.modifiers);

  const button = (
    name: string,
    face: string | LucideIcon,
    onPress: () => void,
    { active = false, width, always = false }: { active?: boolean; width?: number; always?: boolean } = {},
  ) => {
    const Icon = typeof face === "string" ? null : face;
    return (
      <ChatGlassButton
        key={name}
        accessibilityLabel={name}
        accessibilityValue={active ? { text: t("mobile.remoteTools.terminal.keyHeld") } : undefined}
        className={`flex-1 flex-row items-center justify-center ${width ? "" : "px-3.5"}`}
        fallbackBackground={active ? accent : field}
        liquidGlassAvailable={liquidGlass && !active}
        height={TERMINAL_KEY_HEIGHT}
        width={width}
        disabled={disabled && !always}
        onPress={() => {
          void haptics.selection();
          onPress();
        }}
      >
        {Icon ? (
          <Icon color={String(foreground)} size={ICON_SIZE} strokeWidth={2} />
        ) : (
          <Typography.Paragraph
            type="body-sm"
            weight="semibold"
            style={active ? { color: String(accentForeground) } : undefined}
          >
            {String(face)}
          </Typography.Paragraph>
        )}
      </ChatGlassButton>
    );
  };
  const key = (name: string, face: string | LucideIcon, value: TerminalKey) =>
    button(
      name,
      face,
      () => {
        keyboard.key(value);
        onPressed();
      },
      { width: typeof face === "string" ? undefined : ICON_WIDTH },
    );
  const modifier = (name: string, face: string, value: keyof KeyModifiers) =>
    button(name, face, () => keyboard.toggle(value), { active: held[value] });

  return (
    <ScrollView
      horizontal
      accessibilityLabel={t("mobile.remoteTools.terminal.keys")}
      keyboardShouldPersistTaps="always"
      showsHorizontalScrollIndicator={false}
      style={{ flexGrow: 0, height: TERMINAL_KEY_HEIGHT }}
      contentContainerStyle={{ gap: 8, paddingLeft: insets.left + 12, paddingRight: insets.right + 12 }}
    >
      {button(
        t(keyboardShown ? "mobile.remoteTools.terminal.keyboardHide" : "mobile.remoteTools.terminal.keyboardShow"),
        keyboardShown ? KeyboardOff : Keyboard,
        onKeyboard,
        { width: ICON_WIDTH, always: keyboardShown },
      )}
      {key(t("mobile.remoteTools.terminal.keyEscape"), "Esc", "escape")}
      {key(t("mobile.remoteTools.terminal.keyTab"), "Tab", "tab")}
      {modifier(t("mobile.remoteTools.terminal.keyControl"), "Ctrl", "ctrl")}
      {modifier(t("mobile.remoteTools.terminal.keyAlt"), "Alt", "alt")}
      {key(t("mobile.remoteTools.terminal.keyLeft"), ArrowLeft, "left")}
      {key(t("mobile.remoteTools.terminal.keyUp"), ArrowUp, "up")}
      {key(t("mobile.remoteTools.terminal.keyDown"), ArrowDown, "down")}
      {key(t("mobile.remoteTools.terminal.keyRight"), ArrowRight, "right")}
      {button(t("mobile.remoteTools.terminal.keyInterrupt"), "^C", () => {
        keyboard.interrupt();
        onPressed();
      })}
      {TERMINAL_SIGNS.map(([sign, name]) =>
        button(
          t(terminalSignKey(name)),
          sign,
          () => {
            keyboard.text(sign);
            onPressed();
          },
          { width: SIGN_WIDTH },
        ),
      )}
      {key(t("mobile.remoteTools.terminal.keyHome"), "Home", "home")}
      {key(t("mobile.remoteTools.terminal.keyEnd"), "End", "end")}
      {key(t("mobile.remoteTools.terminal.keyPageUp"), "PgUp", "pageUp")}
      {key(t("mobile.remoteTools.terminal.keyPageDown"), "PgDn", "pageDown")}
    </ScrollView>
  );
}
