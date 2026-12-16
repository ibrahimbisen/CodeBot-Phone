import type { AgentTask } from "@codebot/contracts/ipc";
import { router } from "expo-router";
import { Typography } from "heroui-native";
import { useCallback } from "react";
import { Pressable, View } from "react-native";
import { useCSSVariable } from "uniwind";
import { TaskListRow } from "@/features/servers/components/task-list-row";
import { haptics } from "@/shared/lib/haptics";
import { useText } from "@/shared/lib/text";
import { typeScale } from "@/shared/lib/type-scale";
import { CHAT_ROW_AVATAR_SIZE } from "./chat-row";
import { FOLDER_INDENT } from "./sidebar-section-header";

/** Child rows start under the name of the agent, after its avatar, like the threads of the desktop sidebar. */
const CHILD_INDENT = CHAT_ROW_AVATAR_SIZE;

export function AgentThreadChildRow({
  serverId,
  agentId,
  task,
  depth = 0,
}: {
  serverId: string;
  agentId: string;
  task: AgentTask;
  depth?: number;
}) {
  const open = useCallback(
    (opened: AgentTask) =>
      router.push({ pathname: "/task/[taskId]", params: { serverId, agentId, taskId: opened.id } }),
    [serverId, agentId],
  );
  return (
    <View style={{ paddingLeft: CHILD_INDENT + depth * FOLDER_INDENT }}>
      <TaskListRow task={task} onPress={open} />
    </View>
  );
}

export function AgentSubagentsChildRow({
  serverId,
  agentId,
  messageId,
  running,
  title,
  depth = 0,
}: {
  serverId: string;
  agentId: string;
  messageId: string;
  running: number;
  title: string;
  depth?: number;
}) {
  const { t } = useText();
  const accent = String(useCSSVariable("--codebot-accent-text"));
  const label = t("mobile.chat.subagents.running", { count: running });
  return (
    <View style={{ paddingLeft: CHILD_INDENT + depth * FOLDER_INDENT }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title ? `${label}, ${title}` : label}
        className="flex-row items-center gap-3 px-5 py-2.5"
        style={({ pressed }) => ({ opacity: pressed ? 0.58 : 1 })}
        onPress={() => {
          void haptics.selection();
          // Without a message, the subagents run in a chat this phone has not opened: open the chat of the agent.
          if (!messageId) router.push({ pathname: "/chat/[agentId]", params: { agentId, serverId } });
          else router.push({ pathname: "/subagent", params: { agentId, serverId, messageId } });
        }}
      >
        <View className="min-w-0 flex-1 gap-0.5">
          <Typography.Paragraph className="font-medium" numberOfLines={1} style={typeScale.body}>
            {label}
          </Typography.Paragraph>
          {title ? (
            <Typography.Paragraph className="text-muted" numberOfLines={1} style={typeScale.caption}>
              {title}
            </Typography.Paragraph>
          ) : null}
        </View>
        <View className="size-4 items-center justify-center" accessibilityElementsHidden>
          <View className="size-2 rounded-full" style={{ backgroundColor: accent }} />
        </View>
      </Pressable>
    </View>
  );
}
