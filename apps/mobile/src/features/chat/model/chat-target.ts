import type { ChannelIcon, TeamPerson } from "@codebot/contracts/ipc";
import type { ReactNode } from "react";
import type { MobileAgent } from "@/features/workspace/model/workspace-types";
import type { MenuAction } from "@/shared/components/menu-view";

export type ChatTarget =
  | (Pick<MobileAgent, "id" | "serverId" | "name" | "avatarSeed" | "avatarHue" | "avatarColor"> & { kind: "agent" })
  | {
      kind: "channel";
      id: string;
      serverId: string;
      name: string;
      members: MobileAgent[];
      icon?: ChannelIcon | null;
      imageUrl?: string | null;
    };

export type AgentChatTarget = Extract<ChatTarget, { kind: "agent" }>;

export interface HostedChatParts {
  host: TeamPerson | null;
  subtitle: string;
  menu: { label: string; actions: MenuAction[]; onPressAction: (id: string) => void };
  accessory: ReactNode;
}
