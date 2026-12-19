import type { ChannelAgentState } from "@codebot/contracts/ipc";
import * as Crypto from "expo-crypto";
import { Button, Typography } from "heroui-native";
import { useState } from "react";
import { View } from "react-native";
import { useMobileWorkspaceActions } from "@/features/workspace/context/mobile-workspace-context";
import { haptics } from "@/shared/lib/haptics";
import { useText } from "@/shared/lib/text";

function Line({ children, live = false }: { children: string; live?: boolean }) {
  return (
    <Typography.Paragraph
      type="body-xs"
      accessibilityLiveRegion={live ? "polite" : undefined}
      className="px-5 py-1 text-text-secondary"
    >
      {children}
    </Typography.Paragraph>
  );
}

function FailedAgent({ serverId, channelId, state }: { serverId: string; channelId: string; state: ChannelAgentState }) {
  const { t, sourceText, errorMessage } = useText();
  const { channelStore } = useMobileWorkspaceActions();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const retry = () => {
    void haptics.impact("soft");
    setPending(true);
    setError(null);
    channelStore
      .command(serverId, {
        type: "resume",
        operationId: Crypto.randomUUID(),
        channelId,
        taskId: state.taskId,
        recipientAgentId: null,
      })
      .catch((cause: unknown) => setError(errorMessage(cause, t("mobile.channel.guest.retryFailed"))))
      .finally(() => setPending(false));
  };
  return (
    <View className="mx-4 my-1 flex-row items-center gap-3 rounded-2xl bg-control px-4 py-2.5">
      <View className="min-w-0 flex-1">
        <Typography.Paragraph type="body-sm" className="font-semibold">
          {t("guest-chat.agent.failed", { name: state.name })}
        </Typography.Paragraph>
        <Typography.Paragraph type="body-xs" className="text-text-secondary" numberOfLines={3}>
          {error ?? (state.reason ? sourceText(state.reason) : t("guest-chat.agent.askAgain"))}
        </Typography.Paragraph>
      </View>
      {state.retry ? (
        <Button size="sm" variant="primary" isDisabled={pending} onPress={retry}>
          <Button.Label>{t("common.tryAgain")}</Button.Label>
        </Button>
      ) : null}
    </View>
  );
}

export function InvitedChatAccessory({
  serverId,
  channelId,
  hostName,
  offline,
  connecting,
  typingNames,
  states,
  agentHint,
}: {
  serverId: string;
  channelId: string;
  hostName: string;
  offline: boolean;
  connecting: boolean;
  typingNames: readonly string[];
  states: readonly ChannelAgentState[];
  agentHint: boolean;
}) {
  const { t, format } = useText();
  if (offline)
    return <Line live>{`${t("guest-chat.offline.title", { host: hostName })} ${t("guest-chat.offline.bar")}`}</Line>;
  if (connecting) return <Line live>{t("guest-chat.connecting")}</Line>;
  const [first] = typingNames;
  return (
    <>
      {first !== undefined ? (
        <Line live>
          {typingNames.length === 1
            ? t("mobile.channel.guest.typing.one", { name: first })
            : t("mobile.channel.guest.typing.many", { names: format.list(typingNames) })}
        </Line>
      ) : null}
      {states.map((state) =>
        state.state === "approval" ? (
          <Line key={state.taskId} live>
            {t("guest-chat.agent.approval", { name: state.name, host: hostName })}
          </Line>
        ) : state.state === "failed" ? (
          <FailedAgent key={state.taskId} serverId={serverId} channelId={channelId} state={state} />
        ) : null,
      )}
      {agentHint ? <Line>{t("chat-invitations.people.agentsHint")}</Line> : null}
    </>
  );
}
