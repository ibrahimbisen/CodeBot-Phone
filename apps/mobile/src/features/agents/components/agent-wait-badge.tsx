import type { MobileTextKey, MobileTranslate } from "@codebot/i18n/mobile";
import { Typography } from "heroui-native";
import { useThemeColor } from "heroui-native/hooks";
import type { LucideIcon } from "lucide-react-native";
import MessageCircleQuestionMark from "lucide-react-native/icons/message-circle-question-mark";
import MousePointer2 from "lucide-react-native/icons/mouse-pointer-2";
import ShieldCheck from "lucide-react-native/icons/shield-check";
import { View } from "react-native";
import { useCSSVariable } from "uniwind";
import { useAttentionColors } from "@/features/agents/components/attention-colors";
import type { MobileAgentWaitReason } from "@/features/workspace/model/agent-activity";
import { useText } from "@/shared/lib/text";
import { typeScale } from "@/shared/lib/type-scale";

const WAIT_ICON = {
  question: MessageCircleQuestionMark,
  approval: ShieldCheck,
  takeover: MousePointer2,
} as const satisfies Record<MobileAgentWaitReason, LucideIcon>;

export const AGENT_WAIT_ACTION = {
  question: "mobile.agent.list.waiting.action.question",
  approval: "mobile.agent.list.waiting.action.approval",
  takeover: "mobile.agent.list.waiting.action.takeover",
} as const satisfies Record<MobileAgentWaitReason, MobileTextKey>;

export const AGENT_WAIT_STATE = {
  question: "mobile.agent.list.waiting.state.question",
  approval: "mobile.agent.list.waiting.state.approval",
  takeover: "mobile.agent.list.waiting.state.takeover",
} as const satisfies Record<MobileAgentWaitReason, MobileTextKey>;

export function agentListStateLabel(
  t: MobileTranslate,
  label: string,
  waitReason: MobileAgentWaitReason | undefined,
  unreadCount: number,
  unreadThreads: boolean,
): string {
  if (waitReason) return t("mobile.agent.list.withState", { label, state: t(AGENT_WAIT_STATE[waitReason]) });
  if (unreadCount > 0 || unreadThreads)
    return t("mobile.agent.list.withState", {
      label,
      state:
        unreadCount > 0 ? t("mobile.agent.list.unread", { count: unreadCount }) : t("mobile.agent.list.unreadThreads"),
    });
  return label;
}

/** The word of a chat that needs you, in the place of its time: "Answer", "Review", "Take over". */
export function AgentWaitChip({ reason }: { reason: MobileAgentWaitReason }) {
  const { t } = useText();
  const colors = useAttentionColors();
  const Icon = WAIT_ICON[reason];
  return (
    <View className="flex-row items-center gap-1">
      <Icon color={colors.waitingText} size={13} strokeWidth={2.4} />
      <Typography.Paragraph
        className="font-semibold"
        style={[typeScale.small, { color: colors.waitingText }]}
        numberOfLines={1}
      >
        {t(AGENT_WAIT_ACTION[reason])}
      </Typography.Paragraph>
    </View>
  );
}

export function AgentWaitingGroupHeader({ count }: { count: number }) {
  const { t, format } = useText();
  const [background] = useThemeColor(["background"]);
  const [warning] = useCSSVariable(["--codebot-warning"]);
  return (
    <View
      accessible
      accessibilityRole="header"
      accessibilityLabel={t("mobile.agent.list.waiting.label", { count })}
      className="flex-row items-center gap-1.5 px-5 pt-5 pb-1.5"
    >
      <Typography.Paragraph className="font-medium text-muted" style={typeScale.caption}>
        {t("mobile.agent.list.waiting.title")}
      </Typography.Paragraph>
      <View
        className="h-5 min-w-5 items-center justify-center rounded-full px-1.5"
        style={{ backgroundColor: String(warning) }}
      >
        <Typography.Paragraph className="font-semibold" style={[typeScale.small, { color: String(background) }]}>
          {format.number(count)}
        </Typography.Paragraph>
      </View>
    </View>
  );
}

export function AgentUnreadGroupHeader({ count }: { count: number }) {
  const { t, format } = useText();
  return (
    <View
      accessible
      accessibilityRole="header"
      accessibilityLabel={t("mobile.agent.list.unreadGroup.label", { count })}
      className="flex-row items-center gap-1.5 px-5 pt-5 pb-1.5"
    >
      <Typography.Paragraph className="font-medium text-muted" style={typeScale.caption}>
        {t("mobile.agent.list.unreadGroup.title")}
      </Typography.Paragraph>
      <View className="h-5 min-w-5 items-center justify-center rounded-full bg-default px-1.5">
        <Typography.Paragraph className="font-semibold text-muted" style={typeScale.small}>
          {format.number(count)}
        </Typography.Paragraph>
      </View>
    </View>
  );
}
