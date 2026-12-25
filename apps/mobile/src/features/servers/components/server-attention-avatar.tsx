import { serverPlushHex } from "@codebot/brand/bloub-avatar";
import { agentNotificationLevelMap } from "@codebot/contracts/ipc";
import { Typography } from "heroui-native";
import { type ReactNode, useCallback, useEffect, useSyncExternalStore } from "react";
import { View } from "react-native";
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedProps,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import Svg, { Rect } from "react-native-svg";
import { useAttentionColors } from "@/features/agents/components/attention-colors";
import { useChannels } from "@/features/channels/components/use-channels";
import { SERVER_AVATAR_CORNER_RATIO, ServerAvatar } from "@/features/servers/components/server-avatar";
import { useSyncedNotificationLevels } from "@/features/settings/model/notification-levels";
import { selectLiveState } from "@/features/workspace/components/use-live-workspace";
import { useMobileWorkspaceSelector } from "@/features/workspace/context/mobile-workspace-context";
import { serverAttentionWords } from "@/features/workspace/model/attention-words";
import { type ServerMark, serverMark } from "@/features/workspace/model/chat-attention";
import { showsOnline } from "@/features/workspace/model/server-status";
import type { MobileServer } from "@/features/workspace/model/workspace-types";
import { useReducedMotion } from "@/shared/lib/motion";

const NONE: readonly string[] = [];
const SCALE_WITH_RING = 0.8;
const RING = 1.5;
const ARC_MS = 2_400;
const BADGE = 16;
const RING_CORNER = 12;
const AnimatedRect = Animated.createAnimatedComponent(Rect);

/** How bright a colour is (WCAG). The badge of a light server colour has black digits. */
function luminance(hex: string): number {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((start) => {
    const part = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    return part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** The marks of one server from the data that the phone holds for all its connected servers. */
export function useServerMark(server: MobileServer): { mark: ServerMark; words: string } {
  const liveState = useMobileWorkspaceSelector(selectLiveState);
  const agents = useMobileWorkspaceSelector((workspace) => workspace.agents);
  const leftOut = useMobileWorkspaceSelector((workspace) => workspace.leftOutChatIdsByServer[server.id] ?? NONE);
  const levels = useSyncedNotificationLevels((state) => state.servers[server.id]);
  const { channels } = useChannels(server.id);
  const online = showsOnline(server);
  const select = useCallback(() => {
    const none = JSON.stringify({ waiting: 0, unread: 0, working: false });
    if (!online) return none;
    const { unreadAgentIds, activityByServer, threadWaitsByServer } = liveState.get();
    const unreadIds = new Set(unreadAgentIds);
    const skipped = new Set(leftOut);
    const activity = activityByServer[server.id] ?? {};
    const muted = levels ? agentNotificationLevelMap(levels) : undefined;
    const threadWaits = new Set((threadWaitsByServer[server.id] ?? []).map((wait) => wait.agentId));
    let waiting = 0;
    let unread = 0;
    let working = false;
    for (const agent of agents) {
      if (agent.serverId !== server.id || skipped.has(agent.id)) continue;
      const phase = activity[agent.id]?.phase;
      const busy = phase !== undefined && phase !== "waiting";
      working ||= busy;
      if (phase === "waiting" || threadWaits.has(agent.id)) waiting += 1;
      else if (!busy && muted?.get(agent.id) !== "nothing" && unreadIds.has(agent.id)) unread += 1;
    }
    for (const channel of channels)
      if (!channel.archived && !skipped.has(channel.id) && channel.unreadCount > 0) unread += 1;
    return JSON.stringify({ waiting, unread, working });
  }, [liveState, online, server.id, agents, leftOut, levels, channels]);
  const counts = useSyncExternalStore(liveState.subscribe, select);
  const parsed: { waiting: number; unread: number; working: boolean } = JSON.parse(counts);
  return { mark: serverMark(parsed), words: serverAttentionWords(parsed) };
}

/** Gives a server row its marks. The row is made by a function, so it cannot read them itself. */
export function ServerMarks({
  server,
  children,
}: {
  server: MobileServer;
  children: (marks: { mark: ServerMark; words: string }) => ReactNode;
}) {
  return children(useServerMark(server));
}

function ServerArc({ size }: { size: number }) {
  const colors = useAttentionColors();
  const reduced = useReducedMotion();
  const offset = useSharedValue(0);
  // The same shape as the ring of the desktop: a rounded square of 36 with a corner of 12.
  const side = size - RING;
  const corner = (size * RING_CORNER) / 36 - RING / 2;
  const length = 4 * (side - 2 * corner) + 2 * Math.PI * corner;
  useEffect(() => {
    offset.set(0);
    if (reduced) return;
    offset.set(
      withRepeat(
        withTiming(-length, { duration: ARC_MS, easing: Easing.linear, reduceMotion: ReduceMotion.Never }),
        -1,
        false,
      ),
    );
  }, [offset, reduced, length]);
  const props = useAnimatedProps(() => ({ strokeDashoffset: offset.get() }));
  const rect = { x: RING / 2, y: RING / 2, width: side, height: side, rx: corner, fill: "none" } as const;
  return (
    <Svg width={size} height={size} style={{ position: "absolute" }}>
      <Rect {...rect} stroke={colors.primary} strokeOpacity={0.16} strokeWidth={RING} />
      <AnimatedRect
        {...rect}
        animatedProps={props}
        stroke={colors.primary}
        strokeOpacity={0.7}
        strokeWidth={RING}
        strokeLinecap="round"
        strokeDasharray={[length * 0.26, length * 0.74]}
      />
    </Svg>
  );
}

/** The server picture with its marks, as on the desktop rail: a ring in the server colour, a number, or an arc. */
export function ServerAttentionAvatar({
  server,
  size,
  mark,
}: {
  server: MobileServer;
  size: number;
  mark: ServerMark;
}) {
  const colors = useAttentionColors();
  const color = server.logoKey ? colors.unread : serverPlushHex(server.id, server.appearance?.color ?? null);
  if (!mark.ring) return <ServerAvatar server={server} size={size} />;
  const badgeColor = mark.waiting ? colors.waiting : color;
  return (
    <View style={{ width: size, height: size }}>
      {mark.ring === "working" ? (
        <ServerArc size={size} />
      ) : (
        <View
          style={{
            position: "absolute",
            width: size,
            height: size,
            borderRadius: (size * RING_CORNER) / 36,
            borderCurve: "continuous",
            borderWidth: RING,
            borderColor: color,
          }}
        />
      )}
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size * SERVER_AVATAR_CORNER_RATIO,
          transform: [{ scale: SCALE_WITH_RING }],
        }}
      >
        <ServerAvatar server={server} size={size} />
      </View>
      {mark.badge ? (
        <View
          style={{
            position: "absolute",
            top: -3,
            right: -4,
            minWidth: BADGE,
            height: BADGE,
            borderRadius: BADGE / 2,
            paddingHorizontal: 4,
            backgroundColor: badgeColor,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Typography
            weight="bold"
            style={{
              color: luminance(badgeColor) > 0.178 ? "#000000" : "#ffffff",
              fontSize: 10,
              lineHeight: 12,
              fontVariant: ["tabular-nums"],
            }}
          >
            {mark.waiting ? `?${mark.badge}` : mark.badge}
          </Typography>
        </View>
      ) : null}
    </View>
  );
}
