import { Typography } from "heroui-native";
import Bot from "lucide-react-native/icons/bot";
import { createContext, useContext } from "react";
import { Pressable, View } from "react-native";
import { useCSSVariable } from "uniwind";
import { haptics } from "@/shared/lib/haptics";
import { useText } from "@/shared/lib/text";
import { typeScale } from "@/shared/lib/type-scale";

/** What the agent list knows about the running subagents and threads of each agent. */
export interface AgentRunningState {
  counts: ReadonlyMap<string, number>;
  expanded: ReadonlySet<string>;
  toggle: (agentId: string) => void;
}

const NO_COUNTS: ReadonlyMap<string, number> = new Map();
const NO_EXPANDED: ReadonlySet<string> = new Set();

export const AgentRunningContext = createContext<AgentRunningState>({
  counts: NO_COUNTS,
  expanded: NO_EXPANDED,
  toggle: () => undefined,
});

/**
 * The small blue badge of the desktop sidebar: a bot icon and the number of running subagents and threads of the
 * agent. A tap opens or closes the list under the agent. Nothing shows when nothing runs.
 */
export function AgentRunningBadge({ agentId }: { agentId: string }) {
  const { counts, expanded, toggle } = useContext(AgentRunningContext);
  const { t, format } = useText();
  const [soft, text] = useCSSVariable(["--codebot-accent-soft", "--codebot-accent-text"]);
  const count = counts.get(agentId);
  if (count === undefined) return null;
  const open = expanded.has(agentId);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("mobile.chat.subagents.running", { count })}
      accessibilityState={{ expanded: open }}
      hitSlop={10}
      onPress={() => {
        void haptics.selection();
        toggle(agentId);
      }}
    >
      <View
        className="h-5 flex-row items-center gap-0.5 rounded-full px-1.5"
        style={{ backgroundColor: String(soft), opacity: open ? 1 : 0.9 }}
      >
        <Bot color={String(text)} size={12} strokeWidth={2.4} />
        {count > 0 ? (
          <Typography.Paragraph className="font-semibold" style={[typeScale.small, { color: String(text) }]}>
            {format.number(count)}
          </Typography.Paragraph>
        ) : null}
      </View>
    </Pressable>
  );
}
