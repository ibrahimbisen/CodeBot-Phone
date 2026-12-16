import { Typography } from "heroui-native";
import { useThemeColor } from "heroui-native/hooks";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Eye from "lucide-react-native/icons/eye";
import { Link } from "expo-router";
import { Pressable, View } from "react-native";
import { BloubAvatar } from "@/features/agents/components/bloub-avatar";
import type { MobileAgent } from "@/features/workspace/model/workspace-types";
import { haptics } from "@/shared/lib/haptics";
import { useText } from "@/shared/lib/text";
import { typeScale } from "@/shared/lib/type-scale";

/**
 * The row at the bottom of the agent list that the desktop sidebar has too: "Hidden (n)". It opens in place and shows the hidden agents under it.
 * `count` is the number of agents that this person hid.
 */
export function AgentHiddenGroupRow({
  count,
  open,
  onPress,
  archived = false,
}: {
  count: number;
  open: boolean;
  onPress: () => void;
  /** The row of the archived agents ("Archived (n)") instead of the hidden ones. */
  archived?: boolean;
}) {
  const { t } = useText();
  const [muted] = useThemeColor(["muted"]);
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={t(
        archived ? "mobile.agent.archived.group.label" : "mobile.agent.hidden.group.label",
        { count },
      )}
      onPress={onPress}
      className="flex-row items-center gap-1.5 px-5 pt-5 pb-1.5"
    >
      <Typography.Paragraph className="font-medium text-muted" style={typeScale.caption}>
        {t(archived ? "mobile.agent.archived.group.title" : "mobile.agent.hidden.group.title")}
      </Typography.Paragraph>
      <Typography.Paragraph className="text-muted" style={typeScale.caption}>
        {t("mobile.agent.hidden.group.count", { count })}
      </Typography.Paragraph>
      <View className="flex-1" />
      <Chevron color={String(muted)} size={16} strokeWidth={1.8} />
    </Pressable>
  );
}

/** The hidden (or archived, with `canShow` false) agents under their row. A tap opens the chat. "Show" brings the agent back to the list. */
export function AgentHiddenGroupBody({
  agents,
  canShow,
  onShow,
}: {
  agents: MobileAgent[];
  canShow: (agentId: string) => boolean;
  onShow: (agent: MobileAgent) => void;
}) {
  const { t } = useText();
  const [foreground] = useThemeColor(["foreground"]);
  return (
    <View>
      {agents.map((agent) => (
        <View key={agent.id} className="min-h-16 flex-row items-center gap-2 px-4 py-1.5">
          <Link
            href={{ pathname: "/chat/[agentId]", params: { agentId: agent.id, serverId: agent.serverId } }}
            asChild
            onPress={() => {
              void haptics.impact("soft");
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("mobile.agent.list.open", { name: agent.name })}
              className="min-w-0 flex-1 flex-row items-center gap-3 px-1 py-1"
              style={({ pressed }) => ({ opacity: pressed ? 0.58 : 0.7 })}
            >
              <BloubAvatar
                agentId={agent.id}
                serverId={agent.serverId}
                hue={agent.avatarHue}
                color={agent.avatarColor}
                seed={agent.avatarSeed}
                size={40}
                animateIdle={false}
              />
              <Typography.Paragraph className="min-w-0 flex-1" weight="semibold" numberOfLines={1}>
                {agent.name}
              </Typography.Paragraph>
            </Pressable>
          </Link>
          {canShow(agent.id) ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("mobile.agent.hidden.showNamed", { name: agent.name })}
              className="min-h-10 flex-row items-center gap-1.5 rounded-full bg-control-active px-3"
              onPress={() => onShow(agent)}
            >
              <Eye color={String(foreground)} size={16} strokeWidth={1.9} />
              <Typography.Paragraph type="body-xs" weight="semibold">
                {t("mobile.agent.hidden.show")}
              </Typography.Paragraph>
            </Pressable>
          ) : null}
        </View>
      ))}
    </View>
  );
}
