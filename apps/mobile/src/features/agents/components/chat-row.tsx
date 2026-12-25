import { Typography } from "heroui-native";
import BellOff from "lucide-react-native/icons/bell-off";
import type { ReactNode } from "react";
import { useWindowDimensions, View } from "react-native";
import { useAttentionColors } from "@/features/agents/components/attention-colors";
import { useTextScale } from "@/features/settings/model/text-size-store";
import { typeScale } from "@/shared/lib/type-scale";

export const CHAT_ROW_AVATAR_SIZE = 60;
export const PINNED_AVATAR_SIZE = 70;
const TITLE_MIN_WIDTH = 64;
const NAME_TITLE_GAP = 6;

export function ChatRowHeading({
  name,
  title,
  leading,
  trailing,
  quiet = false,
  muted = false,
}: {
  name: string;
  title: string;
  leading?: ReactNode;
  trailing: ReactNode;
  /** A chat with nothing new and no work: its name is soft and not bold, as on the desktop. */
  quiet?: boolean;
  /** A bell sign after the name of a muted chat, as on the desktop. */
  muted?: boolean;
}) {
  const colors = useAttentionColors();
  const textScale = useWindowDimensions().fontScale * useTextScale();
  return (
    <View className="flex-row items-center gap-2">
      {leading}
      <View
        style={{
          flex: 1,
          minWidth: 0,
          height: Math.ceil(typeScale.chatName.lineHeight * textScale),
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "baseline",
          columnGap: NAME_TITLE_GAP,
          overflow: "hidden",
        }}
      >
        <Typography.Paragraph
          className={quiet ? "font-normal" : "font-semibold"}
          numberOfLines={1}
          style={[typeScale.chatName, { flexShrink: 1 }, quiet ? { color: colors.readable } : null]}
        >
          {name}
        </Typography.Paragraph>
        {muted ? (
          <View style={{ alignSelf: "center" }}>
            <BellOff color={colors.readable} size={14} strokeWidth={2} />
          </View>
        ) : null}
        {title ? (
          <Typography.Paragraph
            className="text-muted"
            numberOfLines={1}
            style={[typeScale.chatDetail, { flexGrow: 1, flexBasis: 0, minWidth: TITLE_MIN_WIDTH * textScale }]}
          >
            {title}
          </Typography.Paragraph>
        ) : null}
      </View>
      {trailing}
    </View>
  );
}

export function ChatRowTime({ label, unread = false }: { label: string; unread?: boolean }) {
  const colors = useAttentionColors();
  return (
    <Typography.Paragraph
      className={unread ? "font-semibold" : "text-muted"}
      style={[typeScale.chatTime, unread ? { color: colors.unreadText } : null]}
    >
      {label}
    </Typography.Paragraph>
  );
}
