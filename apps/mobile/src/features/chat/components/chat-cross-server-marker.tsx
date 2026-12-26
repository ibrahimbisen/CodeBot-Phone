import { serverPlushHex } from "@codebot/brand/bloub-avatar";
import type { AgentExchangeSummary } from "@codebot/contracts/ipc";
import { Typography } from "heroui-native";
import ArrowDownLeft from "lucide-react-native/icons/arrow-down-left";
import ArrowUpRight from "lucide-react-native/icons/arrow-up-right";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronUp from "lucide-react-native/icons/chevron-up";
import { useCallback } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";
import { useCSSVariable } from "uniwind";
import {
  mayCrossServers,
  type RemoteAgentAddress,
  type RemoteDeliveryState,
  remoteAgentAddress,
  remoteDelivery,
  remoteNames,
} from "@/features/chat/model/cross-server";
import { ServerAvatar } from "@/features/servers/components/server-avatar";
import { mixColor } from "@/features/settings/model/message-color";
import { useMobileWorkspaceSelector } from "@/features/workspace/context/mobile-workspace-context";
import { sameAgentsApartFromMessage } from "@/features/workspace/model/directory-agents";
import { chatServer, showsOnline } from "@/features/workspace/model/server-status";
import { haptics } from "@/shared/lib/haptics";
import { useText } from "@/shared/lib/text";
import { ChatMarkdown } from "./chat-markdown";
import { useKeptOpen } from "./use-kept-open";

const ICON_SIZE = 16;
const LOGO_SIZE = 18;
/** The desktop keeps agent and server on the first line only from this width on. */
const ONE_LINE_WIDTH = 488;

const DELIVERY_KEYS = {
  waiting: "mobile.server.threads.state.queued",
  failed: "mobile.chat.outbox.failed",
  cancelled: "mobile.chat.question.answerCancelled",
} as const satisfies Record<RemoteDeliveryState, string>;

/** The agent and server of an address, from what the message keeps and what the phone knows. */
export function useRemoteParties() {
  const { t } = useText();
  const servers = useMobileWorkspaceSelector((current) => current.servers);
  const invitedServers = useMobileWorkspaceSelector((current) => current.invitedServers);
  const agents = useMobileWorkspaceSelector((current) => current.agents, sameAgentsApartFromMessage);
  return useCallback(
    (address: RemoteAgentAddress, exchange?: AgentExchangeSummary) => {
      const server = chatServer({ servers, invitedServers }, address.serverId);
      const agent = agents.find((item) => item.serverId === address.serverId && item.id === address.agentId);
      const names = remoteNames(exchange, address.id, { agent: agent?.name, server: server?.name });
      return {
        agent,
        server,
        agentName: names.agent ?? t("mobile.chat.exchange.unavailableAgent"),
        serverName: names.server ?? t("mobile.server.settings.serverSection"),
        state: !server
          ? t("mobile.server.providers.status.unavailable")
          : !showsOnline(server) && (server.state === "offline" || server.state === "error" || server.hostOffline)
            ? t("mobile.workspace.status.offline")
            : undefined,
      };
    },
    [servers, invitedServers, agents, t],
  );
}

export function crossServerAddresses(exchange: AgentExchangeSummary, chatServerId: string): RemoteAgentAddress[] {
  if (!mayCrossServers(exchange)) return [];
  const ids = exchange.direction === "incoming" ? [exchange.senderAgentId] : exchange.recipientAgentIds;
  return ids.flatMap((id) => remoteAgentAddress(id, chatServerId) ?? []);
}

/** A message with an agent of another server: one framed line in the colour of that server. */
export function ChatCrossServerMarker({
  id,
  exchange,
  chatServerId,
  addresses,
  remote,
}: {
  id: string;
  exchange: AgentExchangeSummary;
  chatServerId: string;
  addresses: readonly [RemoteAgentAddress, ...RemoteAgentAddress[]];
  remote: { text: string; createdAt: string } | undefined;
}) {
  const { t, format } = useText();
  const party = useRemoteParties();
  const [open, setOpen] = useKeptOpen(`marker:${id}`, false);
  const { width, fontScale } = useWindowDimensions();
  const variables = useCSSVariable([
    "--codebot-text-primary",
    "--codebot-text-muted",
    "--codebot-bg-surface",
    "--codebot-danger-text",
  ]);
  const primary = String(variables[0]);
  const muted = String(variables[1]);
  const surface = String(variables[2]);
  const danger = String(variables[3]);

  const [address] = addresses;
  const { server, agentName, serverName, state } = party(address, exchange);
  const more = addresses.length - 1;
  const name = more > 0 ? `${agentName} +${more}` : agentName;
  const incoming = exchange.direction === "incoming";
  const direction = t(incoming ? "mobile.agent.record.from" : "mobile.agent.record.to");
  const delivery = remoteDelivery(exchange, chatServerId);
  const deliveryLabel = delivery ? t(DELIVERY_KEYS[delivery.state]) : undefined;
  const date = remote ? new Date(remote.createdAt) : null;
  const time =
    date && !Number.isNaN(date.getTime()) ? format.date(date, { hour: "numeric", minute: "2-digit" }) : undefined;

  const color = server ? serverPlushHex(address.serverId, server.appearance?.color) : muted;
  const edge = mixColor(color, primary, 0.24) ?? color;
  const tint = mixColor(surface, color, 0.16) ?? surface;
  const oneLine = width >= ONE_LINE_WIDTH && fontScale <= 1.3;
  // With large text or a small screen every name gets a line of its own.
  const stacked = fontScale > 1.3 || width < 360;
  const Arrow = incoming ? ArrowDownLeft : ArrowUpRight;
  const Chevron = open ? ChevronUp : ChevronDown;
  const textStyle = { color: primary };
  const softStyle = { color: primary, opacity: 0.72 };

  const directionPiece = (
    <View className="flex-row items-center gap-1">
      <Arrow size={ICON_SIZE} color={primary} />
      <Typography.Paragraph type="body-sm" weight="semibold" style={textStyle}>
        {direction}
      </Typography.Paragraph>
    </View>
  );
  // The arrow of the fold stays beside the last text of the line, also when large text wraps the line.
  const chevron = <Chevron size={ICON_SIZE} color={primary} />;
  const timeText = time ? (
    <Typography.Paragraph type="body-sm" style={[softStyle, { fontVariant: ["tabular-nums"] }]}>
      {time}
    </Typography.Paragraph>
  ) : null;
  const stampPieces = deliveryLabel ? (
    <>
      {timeText}
      <View className="flex-row items-center gap-2">
        <Typography.Paragraph
          type="body-sm"
          weight="semibold"
          style={{ color: delivery?.state === "failed" ? danger : primary }}
        >
          {deliveryLabel}
        </Typography.Paragraph>
        {chevron}
      </View>
    </>
  ) : (
    <View className="flex-row items-center gap-2">
      {timeText}
      {chevron}
    </View>
  );
  const who = (
    <View className={stacked ? "items-start gap-0.5" : "min-w-0 flex-row items-center gap-1.5"}>
      <View className={stacked ? "flex-row items-center gap-1.5" : "min-w-0 shrink flex-row items-center gap-1.5"}>
        {server ? (
          <ServerAvatar server={server} size={LOGO_SIZE} showStatus={false} />
        ) : (
          <View className="rounded-md" style={{ width: LOGO_SIZE, height: LOGO_SIZE, backgroundColor: muted }} />
        )}
        <Typography.Paragraph
          type="body-sm"
          weight="semibold"
          numberOfLines={stacked ? 3 : 1}
          className="shrink"
          style={textStyle}
        >
          {name}
        </Typography.Paragraph>
      </View>
      {stacked ? null : (
        <Typography.Paragraph type="body-sm" style={textStyle}>
          ·
        </Typography.Paragraph>
      )}
      <Typography.Paragraph type="body-sm" numberOfLines={stacked ? 3 : 1} className="shrink" style={textStyle}>
        {serverName}
      </Typography.Paragraph>
      {state ? (
        <Typography.Paragraph type="body-sm" style={softStyle}>
          {`(${state})`}
        </Typography.Paragraph>
      ) : null}
    </View>
  );

  const text = remote?.text.trim() ? remote.text : null;
  return (
    <View className="w-full items-center gap-1.5 py-0.5">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[direction, agentName, more > 0 ? `+${more}` : "", serverName, state, time, deliveryLabel]
          .filter(Boolean)
          .join(", ")}
        accessibilityState={{ expanded: open }}
        onPress={() => {
          void haptics.selection();
          setOpen((value) => !value);
        }}
        className={oneLine ? "max-w-full justify-center" : "w-full justify-center"}
        style={({ pressed }) => ({ minHeight: 44, opacity: pressed ? 0.6 : 1 })}
      >
        <View
          className={oneLine ? "flex-row items-center gap-2 px-3 py-1" : "gap-0.5 px-3 py-1.5"}
          style={{
            backgroundColor: tint,
            borderColor: edge,
            borderWidth: 1.5,
            borderRadius: oneLine ? 999 : 16,
            borderCurve: "continuous",
          }}
        >
          {oneLine ? (
            <>
              {directionPiece}
              {who}
              {stampPieces}
            </>
          ) : (
            <>
              <View className="flex-row flex-wrap items-center gap-x-2">
                {directionPiece}
                {stampPieces}
              </View>
              {who}
            </>
          )}
        </View>
      </Pressable>
      {open && (text || delivery?.error) ? (
        <View
          className="w-full gap-1 px-3.5 py-2"
          style={{
            backgroundColor: surface,
            borderStartWidth: 4,
            borderStartColor: edge,
            borderTopStartRadius: 6,
            borderBottomStartRadius: 6,
            borderTopEndRadius: 16,
            borderBottomEndRadius: 16,
            borderCurve: "continuous",
          }}
        >
          {text ? <ChatMarkdown body={text} color={primary} finished /> : null}
          {delivery?.error ? (
            <Typography.Paragraph type="body-sm" style={{ color: danger }}>
              {delivery.error}
            </Typography.Paragraph>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
