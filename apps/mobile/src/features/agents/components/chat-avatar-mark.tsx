import { type ReactNode, useEffect, useId } from "react";
import { View } from "react-native";
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { useAttentionColors } from "@/features/agents/components/attention-colors";
import { ChatBadgeMark } from "@/features/agents/components/chat-badge";
import type { ChatMark, ChatTone } from "@/features/workspace/model/chat-attention";
import { useReducedMotion } from "@/shared/lib/motion";

const RING_GAP = 3;
const RING_WIDTH = 2;
const RINGED_SCALE = 0.86;
const WORKING_TURN_MS = 1_400;

/** The ring of the desktop row: unread, needs you, or the turning arc of a working agent. */
export function AvatarRing({ size, ring }: { size: number; ring: NonNullable<ChatMark["ring"]> }) {
  const colors = useAttentionColors();
  const reduced = useReducedMotion();
  const turn = useSharedValue(0);
  const spins = ring === "working" && !reduced;
  useEffect(() => {
    turn.set(0);
    if (!spins) return;
    turn.set(
      withRepeat(
        withTiming(360, { duration: WORKING_TURN_MS, easing: Easing.linear, reduceMotion: ReduceMotion.Never }),
        -1,
        false,
      ),
    );
  }, [spins, turn]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get()}deg` }] }));
  const outer = size + RING_GAP * 2;
  const radius = (outer - RING_WIDTH) / 2;
  const length = 2 * Math.PI * radius;
  return (
    <Animated.View
      pointerEvents="none"
      style={[{ position: "absolute", left: -RING_GAP, top: -RING_GAP, width: outer, height: outer }, style]}
    >
      <Svg width={outer} height={outer}>
        <Circle
          cx={outer / 2}
          cy={outer / 2}
          r={radius}
          fill="none"
          strokeWidth={RING_WIDTH}
          stroke={ring === "working" ? colors.primary : ring === "unread" ? colors.unread : colors.waiting}
          strokeOpacity={ring === "working" ? 0.16 : 1}
        />
        {ring === "working" ? (
          <Circle
            cx={outer / 2}
            cy={outer / 2}
            r={radius}
            fill="none"
            strokeWidth={RING_WIDTH}
            stroke={colors.primary}
            strokeDasharray={`${length / 4} ${length}`}
            // The quarter at the top, like the top border of the desktop ring: a circle starts at 3 o'clock.
            transform={`rotate(-135 ${outer / 2} ${outer / 2})`}
          />
        ) : null}
      </Svg>
    </Animated.View>
  );
}

/**
 * An avatar with its ring and badge. A chat row makes the avatar smaller inside the ring, a pinned tile
 * does not, as on the desktop.
 */
export function ChatAvatarMark({
  size,
  mark,
  background,
  shrink = false,
  children,
}: {
  size: number;
  mark: ChatMark;
  background: string;
  shrink?: boolean;
  children: ReactNode;
}) {
  return (
    <View style={{ width: size, height: size }}>
      <View style={{ transform: [{ scale: shrink && mark.ring ? RINGED_SCALE : 1 }] }}>{children}</View>
      {mark.ring ? <AvatarRing size={size} ring={mark.ring} /> : null}
      {mark.badge ? <ChatBadgeMark badge={mark.badge} avatarSize={size} ringColor={background} /> : null}
    </View>
  );
}

/** The soft color at the start of a row that is unread or needs you. */
export function RowTint({ tone }: { tone: ChatTone }) {
  const colors = useAttentionColors();
  const id = `tint-${useId().replaceAll(":", "")}`;
  const color = tone === "waiting" ? colors.waiting : colors.unread;
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={color} stopOpacity={tone === "waiting" ? 0.12 : 0.07} />
            <Stop offset={tone === "waiting" ? "0.7" : "0.62"} stopColor={color} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}
