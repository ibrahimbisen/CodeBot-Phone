import { useId } from "react";
import { View, type ViewStyle } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { SheetScrollEdgeEffect } from "@/shared/components/sheet-scroll-edge-effect";
import { BAR_BUTTON_SIZE } from "@/shared/lib/native-bar";

const FADE_HEIGHT = 40;
const BAR_GAP = 8;

export function chatTopScrimStops(topInset: number): { height: number; solidEnd: number } {
  const solid = topInset + BAR_GAP + BAR_BUTTON_SIZE;
  const height = solid + FADE_HEIGHT;
  return { height, solidEnd: solid / height };
}

export function ChatTopScrim({ topInset, color }: { topInset: number; color: ViewStyle["backgroundColor"] }) {
  const id = `chat-top-scrim-${useId().replaceAll(":", "")}`;
  const { height, solidEnd } = chatTopScrimStops(topInset);
  const fill = String(color ?? "transparent");
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ height, left: 0, position: "absolute", right: 0, top: 0, zIndex: 10 }}
    >
      <SheetScrollEdgeEffect style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }} />
      <Svg width="100%" height="100%" style={{ position: "absolute", left: 0, top: 0 }}>
        <Defs>
          <LinearGradient id={id} x1="0" x2="0" y1="0" y2="1">
            <Stop offset="0" stopColor={fill} stopOpacity={1} />
            <Stop offset={solidEnd} stopColor={fill} stopOpacity={1} />
            <Stop offset={solidEnd + (1 - solidEnd) * 0.5} stopColor={fill} stopOpacity={0.55} />
            <Stop offset="1" stopColor={fill} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}
