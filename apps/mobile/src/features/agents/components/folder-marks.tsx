import { Typography } from "heroui-native";
import { useEffect, useState } from "react";
import { View } from "react-native";
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { useAttentionColors } from "@/features/agents/components/attention-colors";
import { BloubAvatarThumbnail } from "@/features/agents/components/bloub-avatar";
import type { MobileAgent } from "@/features/workspace/model/workspace-types";
import { useReducedMotion } from "@/shared/lib/motion";
import { useText } from "@/shared/lib/text";
import { typeScale } from "@/shared/lib/type-scale";

const FACE = 18;
const FACE_AVATAR = 12;

/** The unread mark of a closed folder, as on the desktop: a face in a ring and the number. */
export function FolderUnreadMark({
  count,
  muted,
  agent,
}: {
  count: number;
  muted: boolean;
  agent: MobileAgent | undefined;
}) {
  const { format } = useText();
  const colors = useAttentionColors();
  return (
    <View className="flex-row items-center gap-1.5">
      {agent ? (
        <View
          style={{
            width: FACE,
            height: FACE,
            borderRadius: FACE / 2,
            borderWidth: 1.5,
            borderColor: muted ? colors.readable : colors.unread,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <BloubAvatarThumbnail
            agentId={agent.id}
            serverId={agent.serverId}
            seed={agent.avatarSeed}
            hue={agent.avatarHue}
            color={agent.avatarColor}
            avatarUrl={agent.avatarUrl}
            size={FACE_AVATAR}
          />
        </View>
      ) : null}
      <Typography.Paragraph
        className="font-bold"
        style={[typeScale.small, { color: muted ? colors.readable : colors.unreadText, fontVariant: ["tabular-nums"] }]}
      >
        {format.number(Math.min(count, 99))}
      </Typography.Paragraph>
    </View>
  );
}

const BAR_MS = 1_200;
const BAR_PART = 0.4;

/** The thin moving line under a closed folder with working agents. It stands still with reduce motion. */
export function FolderWorkingBar() {
  const colors = useAttentionColors();
  const reduced = useReducedMotion();
  const [width, setWidth] = useState(0);
  const place = useSharedValue(0);
  useEffect(() => {
    place.set(0);
    if (reduced) return;
    place.set(
      withRepeat(
        withTiming(1, { duration: BAR_MS, easing: Easing.inOut(Easing.ease), reduceMotion: ReduceMotion.Never }),
        -1,
        false,
      ),
    );
  }, [place, reduced]);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: (place.get() * (1 + BAR_PART) - BAR_PART) * width }],
  }));
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={{ height: 2, borderRadius: 1, overflow: "hidden", opacity: reduced ? 0.6 : 1 }}
    >
      <View
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 0,
          bottom: 0,
          backgroundColor: colors.unread,
          opacity: 0.16,
        }}
      />
      <Animated.View
        style={[
          { width: reduced ? "100%" : width * BAR_PART, height: 2, backgroundColor: colors.unread },
          reduced ? null : style,
        ]}
      />
    </View>
  );
}
