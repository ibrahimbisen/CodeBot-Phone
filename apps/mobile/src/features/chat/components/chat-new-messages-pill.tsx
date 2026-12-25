import { Typography } from "heroui-native";
import X from "lucide-react-native/icons/x";
import { Pressable, View } from "react-native";
import { useAttentionColors } from "@/features/agents/components/attention-colors";
import { DISMISS_NEW_MESSAGES, newMessagesLabel } from "@/features/workspace/model/attention-words";
import { haptics } from "@/shared/lib/haptics";
import { typeScale } from "@/shared/lib/type-scale";

const INK = "#07131f";

/** "2 new messages" above the message box, as on the desktop. A press goes to the newest message. */
export function ChatNewMessagesPill({
  count,
  onPress,
  onDismiss,
}: {
  count: number;
  onPress: () => void;
  onDismiss: () => void;
}) {
  const { newSurface } = useAttentionColors();
  const label = newMessagesLabel(count);
  return (
    <View className="h-11 flex-row items-center rounded-full" style={{ backgroundColor: newSurface }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => {
          void haptics.selection();
          onPress();
        }}
        className="h-11 justify-center pl-4 pr-2"
        style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
      >
        <Typography.Paragraph className="font-semibold" style={[typeScale.preview, { color: INK }]}>
          {label}
        </Typography.Paragraph>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={DISMISS_NEW_MESSAGES}
        onPress={() => {
          void haptics.selection();
          onDismiss();
        }}
        className="h-11 w-11 items-center justify-center"
        style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
      >
        <X size={16} color={INK} strokeWidth={2.4} />
      </Pressable>
    </View>
  );
}
