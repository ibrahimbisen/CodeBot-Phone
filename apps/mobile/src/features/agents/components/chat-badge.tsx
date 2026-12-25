import { Image } from "expo-image";
import { Typography } from "heroui-native";
import MousePointer2 from "lucide-react-native/icons/mouse-pointer-2";
import ShieldCheck from "lucide-react-native/icons/shield-check";
import { View } from "react-native";
import Animated, { Keyframe, ReduceMotion } from "react-native-reanimated";
import { useAttentionColors } from "@/features/agents/components/attention-colors";
import { useAvatarHole } from "@/features/agents/components/avatar-cutout";
import { WorkingBalls } from "@/features/agents/components/working-balls";
import type { ChatBadge } from "@/features/workspace/model/chat-attention";
import { useText } from "@/shared/lib/text";

/** The felt badges are pictures of the desktop's CSS badge (felt texture and colors). */
const FELT = {
  unread: require("../../../../assets/attention/felt-unread.png"),
  "unread-wide": require("../../../../assets/attention/felt-unread-wide.png"),
  muted: require("../../../../assets/attention/felt-muted.png"),
  "muted-wide": require("../../../../assets/attention/felt-muted-wide.png"),
  waiting: require("../../../../assets/attention/felt-waiting.png"),
} as const;

const DESKTOP_AVATAR = 46;
function feltKey(kind: ChatBadge["kind"], wide: boolean): keyof typeof FELT {
  if (kind === "muted") return wide ? "muted-wide" : "muted";
  return wide ? "unread-wide" : "unread";
}

const WAIT_INK = "#141414";
const LARGEST_BADGE_AVATAR = 54;
/** `sidebar-felt-in` of the desktop: the badge grows in. */
const BADGE_IN = new Keyframe({
  0: { opacity: 0, transform: [{ scale: 0.7 }] },
  100: { opacity: 1, transform: [{ scale: 1 }] },
})
  .duration(200)
  .reduceMotion(ReduceMotion.System);

/** The mark on the corner of an avatar: unread count, "?", approval, take over, or working. */
export function ChatBadgeMark({
  badge,
  avatarSize,
  ringColor,
}: {
  badge: ChatBadge;
  avatarSize: number;
  ringColor: string;
}) {
  const { format } = useText();
  const colors = useAttentionColors();
  const reportHole = useAvatarHole();
  const scale = Math.min(avatarSize, LARGEST_BADGE_AVATAR) / DESKTOP_AVATAR;
  const felt = Math.round(16 * scale);
  const outline = Math.max(2, Math.round(3 * scale));
  const wait = badge.kind === "wait";
  const height = wait ? Math.round(18 * scale) : felt;
  const count = badge.kind === "unread" || badge.kind === "muted" ? badge.count : 0;
  const wide = count >= 10;
  const width = badge.kind === "working" ? Math.round(30 * scale) : wide ? Math.round(24 * scale) : height;

  return (
    <Animated.View
      entering={BADGE_IN}
      pointerEvents="none"
      onLayout={reportHole}
      style={{
        position: "absolute",
        right: -Math.round(2 * scale) - outline,
        bottom: -Math.round(1 * scale) - outline,
        padding: outline,
        borderRadius: height / 2 + outline,
        backgroundColor: reportHole ? "transparent" : ringColor,
      }}
    >
      <View style={{ width, height, alignItems: "center", justifyContent: "center" }}>
        {badge.kind === "working" ? (
          <View
            style={{
              width,
              height,
              borderRadius: height / 2,
              backgroundColor: colors.surface,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <WorkingBalls size={Math.round(7 * scale)} />
          </View>
        ) : (
          <>
            <Image
              source={wait ? FELT.waiting : FELT[feltKey(badge.kind, wide)]}
              contentFit="fill"
              style={{ position: "absolute", width, height }}
            />
            {badge.kind === "wait" ? (
              // The desktop sidebar draws the sign of a wait in dark ink on the amber badge.
              badge.reason === "question" ? (
                <Typography
                  style={{ color: WAIT_INK, fontSize: Math.round(13 * scale), lineHeight: height }}
                  className="font-extrabold"
                >
                  ?
                </Typography>
              ) : (
                <View>
                  {badge.reason === "approval" ? (
                    <ShieldCheck color={WAIT_INK} size={Math.round(12 * scale)} strokeWidth={2.75} />
                  ) : (
                    <MousePointer2 color={WAIT_INK} size={Math.round(12 * scale)} strokeWidth={2.75} />
                  )}
                </View>
              )
            ) : count > 0 ? (
              <Typography
                className="font-extrabold"
                numberOfLines={1}
                style={{ color: colors.cream, fontSize: Math.round(14 * scale), lineHeight: height }}
              >
                {format.number(Math.min(count, 99))}
              </Typography>
            ) : null}
          </>
        )}
      </View>
    </Animated.View>
  );
}
