import { Image } from "expo-image";
import { useEffect } from "react";
import { View } from "react-native";
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useReducedMotion } from "@/shared/lib/motion";

const BALLS = [
  require("../../../../assets/attention/ball-lilac.webp"),
  require("../../../../assets/attention/ball-mint.webp"),
  require("../../../../assets/attention/ball-pink.webp"),
] as const;

const CYCLE_MS = 960;
const STAGGER_MS = 130;
const EASE = Easing.bezier(0.5, 0, 0.5, 1);

/** One hop of the desktop's `agent-row-ball-hop`: up at 26 % of the cycle, down again at 44 %, then rest. */
function Ball({ source, index, size }: { source: number; index: number; size: number }) {
  const reduced = useReducedMotion();
  const lift = useSharedValue(0);
  useEffect(() => {
    if (reduced) {
      lift.set(0);
      return;
    }
    lift.set(
      withDelay(
        index * STAGGER_MS,
        withRepeat(
          withSequence(
            withTiming(1, { duration: CYCLE_MS * 0.26, easing: EASE, reduceMotion: ReduceMotion.Never }),
            withTiming(0, { duration: CYCLE_MS * 0.18, easing: EASE, reduceMotion: ReduceMotion.Never }),
            withTiming(0, { duration: CYCLE_MS * 0.56, reduceMotion: ReduceMotion.Never }),
          ),
          -1,
          false,
        ),
      ),
    );
  }, [index, lift, reduced]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: -lift.get() * size * 0.25 }] }));
  return (
    <Animated.View style={[{ width: size, height: size }, style]}>
      <Image source={source} contentFit="contain" style={{ width: size, height: size }} />
    </Animated.View>
  );
}

/** The three felt balls that the desktop shows for a working agent. */
export function WorkingBalls({ size = 7 }: { size?: number }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ flexDirection: "row", alignItems: "flex-end", gap: 1 }}
    >
      {BALLS.map((source, index) => (
        <Ball key={String(source)} source={source} index={index} size={size} />
      ))}
    </View>
  );
}
