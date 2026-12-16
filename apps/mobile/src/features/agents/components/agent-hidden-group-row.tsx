import { Typography } from "heroui-native";
import { useThemeColor } from "heroui-native/hooks";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import { Pressable, View } from "react-native";
import { useText } from "@/shared/lib/text";
import { typeScale } from "@/shared/lib/type-scale";

/**
 * The row at the bottom of the agent list that the desktop sidebar has too: "Hidden (n)". It opens the hidden chats.
 * `count` is the number of agents that this person hid.
 */
export function AgentHiddenGroupRow({ count, onPress }: { count: number; onPress: () => void }) {
  const { t } = useText();
  const [muted] = useThemeColor(["muted"]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("mobile.agent.hidden.group.label", { count })}
      onPress={onPress}
      className="flex-row items-center gap-1.5 px-5 pt-5 pb-1.5"
    >
      <Typography.Paragraph className="font-medium text-muted" style={typeScale.caption}>
        {t("mobile.agent.hidden.group.title")}
      </Typography.Paragraph>
      <Typography.Paragraph className="text-muted" style={typeScale.caption}>
        {t("mobile.agent.hidden.group.count", { count })}
      </Typography.Paragraph>
      <View className="flex-1" />
      <ChevronRight color={String(muted)} size={16} strokeWidth={1.8} />
    </Pressable>
  );
}
