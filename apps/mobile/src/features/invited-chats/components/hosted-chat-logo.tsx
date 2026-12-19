import type { ChannelIcon, TeamPerson } from "@codebot/contracts/ipc";
import { View } from "react-native";
import { ChannelAvatar } from "@/features/channels/components/channel-avatar";
import type { MobileAgent } from "@/features/workspace/model/workspace-types";
import { defaultChatIcon } from "../model/default-chat-icon";
import { PersonFace } from "./person-face";

const NO_AGENTS: ReadonlyMap<string, MobileAgent> = new Map();
const FACE = 0.42;
const LOGO = 0.8;
const RING = 2;

export function HostedChatLogo({
  id,
  name,
  icon,
  imageUrl,
  host,
  size,
  serverId,
  ringColor,
  disconnected = false,
}: {
  id: string;
  name: string;
  icon?: ChannelIcon | null;
  imageUrl?: string | null;
  host: TeamPerson | null;
  size: number;
  serverId?: string;
  ringColor: string;
  disconnected?: boolean;
}) {
  const face = Math.round(size * FACE);
  return (
    <View style={{ width: size, height: size, opacity: disconnected ? 0.6 : 1 }}>
      <View style={{ position: "absolute", right: 0, bottom: 0 }}>
        <ChannelAvatar
          channel={{ id, members: [], icon: icon ?? defaultChatIcon(id, name), ...(imageUrl ? { imageUrl } : {}) }}
          agents={NO_AGENTS}
          size={Math.round(size * LOGO)}
          serverId={serverId}
          disconnected={disconnected}
        />
      </View>
      {host ? (
        <View
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            padding: RING,
            borderRadius: face,
            backgroundColor: ringColor,
          }}
        >
          <PersonFace person={host} size={face - RING} />
        </View>
      ) : null}
    </View>
  );
}
