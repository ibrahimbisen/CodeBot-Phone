import {
  SIDEBAR_FOLDER_LEVELS,
  type SidebarLayoutAction,
  sidebarFolderAncestors,
  sidebarFolderHeight,
  sidebarFolderParents,
  sidebarFolderPath,
} from "@codebot/contracts/ipc";
import { router } from "expo-router";
import { Typography } from "heroui-native";
import { useThemeColor } from "heroui-native/hooks";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Ellipsis from "lucide-react-native/icons/ellipsis";
import Folder from "lucide-react-native/icons/folder";
import FolderDot from "lucide-react-native/icons/folder-dot";
import FolderOpen from "lucide-react-native/icons/folder-open";
import FolderOpenDot from "lucide-react-native/icons/folder-open-dot";
import { memo, useRef, useState } from "react";
import { Alert, Pressable, View } from "react-native";
import Animated, { cubicBezier } from "react-native-reanimated";
import { FolderUnreadMark, FolderWorkingBar } from "@/features/agents/components/folder-marks";
import { showFailureAlert } from "@/features/analytics/failure-reports";
import { useProjectToolsMenu } from "@/features/remote-tools/components/use-remote-tools-menu";
import {
  useMobileWorkspaceReader,
  useMobileWorkspaceSelector,
} from "@/features/workspace/context/mobile-workspace-context";
import { showsOnline } from "@/features/workspace/model/server-status";
import type { MobileAgent } from "@/features/workspace/model/workspace-types";
import { type MenuAction, MenuView } from "@/shared/components/menu-view";
import { haptics } from "@/shared/lib/haptics";
import { useReducedMotion } from "@/shared/lib/motion";
import { currentText, useText } from "@/shared/lib/text";
import { END_X, MIRROR_IN_RTL } from "@/shared/lib/text-direction";
import { typeScale } from "@/shared/lib/type-scale";

/** The desktop indents each folder level by 12 points. */
export const FOLDER_INDENT = 12;

const OPEN_ROTATION = `${90 * END_X}deg`;

export const SidebarSectionHeader = memo(function SidebarSectionHeader({
  id,
  name,
  title,
  parentName,
  custom,
  empty,
  unread,
  unreadMuted,
  unreadAgent,
  working,
  depth: level,
  chatCount,
  project,
  projectFolder,
  visibleSectionIds,
  collapsed,
  first,
  onToggle,
}: {
  id: string;
  name: string;
  title: string;
  parentName: string | null;
  custom: boolean;
  empty: boolean;
  unread: number;
  unreadMuted: boolean;
  unreadAgent: MobileAgent | undefined;
  working: number;
  depth: number;
  chatCount: number;
  project: boolean;
  /** The folder of the project on the server. */
  projectFolder: string | undefined;
  visibleSectionIds: readonly string[];
  collapsed: boolean;
  first: boolean;
  onToggle: (sectionId: string) => void;
}) {
  const { t, format } = useText();
  const workspace = useMobileWorkspaceReader();
  const serverId = useMobileWorkspaceSelector(({ activeServer }) => activeServer.id);
  const online = useMobileWorkspaceSelector(({ activeServer }) => showsOnline(activeServer));
  const foldersSupported = useMobileWorkspaceSelector(({ activeServer, canNestSidebarFolders }) =>
    canNestSidebarFolders(activeServer.id),
  );
  const layout = useMobileWorkspaceSelector(
    ({ activeServer, sidebarByServer }) => sidebarByServer[activeServer.id]?.layout,
  );
  const muted = String(useThemeColor("muted"));
  const reducedMotion = useReducedMotion();
  const pending = useRef(false);
  const [saving, setSaving] = useState(false);
  const index = layout?.order.indexOf(id) ?? -1;
  const parents = layout ? sidebarFolderParents(layout) : new Map<string, string>();
  const nested = parents.size > 0;
  const parentId = parents.get(id) ?? null;
  const siblings = nested
    ? visibleSectionIds.filter((sectionId) => (parents.get(sectionId) ?? null) === parentId)
    : visibleSectionIds;
  const visibleIndex = siblings.indexOf(id);
  const customIds = new Set(layout?.sections.map((section) => section.id));
  const depth = sidebarFolderAncestors(parents, id).length;
  const canNestIn = (targetId: string) =>
    customIds.has(targetId) &&
    targetId !== id &&
    !sidebarFolderAncestors(parents, targetId).includes(id) &&
    sidebarFolderAncestors(parents, targetId).length + 1 + sidebarFolderHeight(parents, id) < SIDEBAR_FOLDER_LEVELS;
  const destinations =
    custom && foldersSupported && layout
      ? visibleSectionIds
          .filter((sectionId) => sectionId !== parentId && canNestIn(sectionId))
          .map((sectionId) => ({ id: sectionId, name: sidebarFolderPath(layout, parents, sectionId).join(" / ") }))
      : [];
  const disabled = !online || saving;
  async function run(action: SidebarLayoutAction) {
    if (pending.current || disabled) return;
    pending.current = true;
    setSaving(true);
    try {
      await workspace().mutateSidebarLayout(serverId, action);
      void (action.type === "move" || action.type === "nest" ? haptics.selection() : haptics.notification("success"));
    } catch (error) {
      void haptics.notification("error");
      const text = currentText();
      showFailureAlert(
        error,
        "agent",
        text.t("mobile.agent.section.changeFailed"),
        text.errorMessage(error, text.t("mobile.agent.section.tryAgain")),
      );
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }
  const projectTools = useProjectToolsMenu(serverId, projectFolder || null);
  const actions: MenuAction[] = [
    ...projectTools.actions,
    ...(custom ? [{ id: "rename", title: t("common.rename"), attributes: { disabled } }] : []),
    ...(custom && foldersSupported
      ? [
          {
            id: "new-inside",
            title: t("mobile.agent.section.newInside"),
            attributes: { disabled: disabled || depth + 1 >= SIDEBAR_FOLDER_LEVELS },
          },
        ]
      : []),
    ...(custom && foldersSupported && (parentId !== null || destinations.length > 0)
      ? [
          {
            id: "nest",
            title: t("mobile.agent.section.moveFolder"),
            attributes: { disabled },
            subactions: [
              ...(parentId !== null ? [{ id: "nest:", title: t("mobile.agent.section.topLevel") }] : []),
              ...destinations.map((destination) => ({ id: `nest:${destination.id}`, title: destination.name })),
            ],
          },
        ]
      : []),
    { id: "up", title: t("mobile.agent.section.moveUp"), attributes: { disabled: disabled || visibleIndex <= 0 } },
    {
      id: "down",
      title: t("mobile.agent.section.moveDown"),
      attributes: { disabled: disabled || visibleIndex >= siblings.length - 1 },
    },
    ...(custom
      ? [{ id: "delete", title: t("mobile.agent.section.delete"), attributes: { disabled, destructive: true } }]
      : []),
  ];
  const closedIcon = collapsed || empty;
  // A project is a folder with a small dot. A plain folder has no dot. Both have the same size and color.
  const FolderIcon = project ? (closedIcon ? FolderDot : FolderOpenDot) : closedIcon ? Folder : FolderOpen;
  const showUnread = collapsed && unread > 0;
  const toggleLabel = t(collapsed ? "mobile.agent.section.expand" : "mobile.agent.section.collapse", { name });
  return (
    <View
      className={first ? "pr-3" : level > 0 ? "pt-2 pr-3" : "pt-7.5 pr-3"}
      style={{ paddingLeft: 20 + level * FOLDER_INDENT }}
    >
      <View className="flex-row items-center">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            showUnread ? `${toggleLabel}, ${t("mobile.agent.section.unread", { count: unread })}` : toggleLabel
          }
          accessibilityState={{ expanded: !collapsed }}
          onPress={() => {
            void haptics.selection();
            onToggle(id);
          }}
          className="min-h-8 flex-1 flex-row items-center gap-1.5"
          hitSlop={{ top: 6, bottom: 6 }}
          style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
        >
          <Typography.Paragraph
            className={`${level === 0 && (custom || project) ? "font-semibold" : "font-medium"} shrink text-muted`}
            numberOfLines={1}
            style={typeScale.caption}
          >
            {level === 0 && parentName ? (
              <Typography.Paragraph className="font-normal text-muted" style={typeScale.caption}>
                {`${parentName} / `}
              </Typography.Paragraph>
            ) : null}
            {title}
          </Typography.Paragraph>
          {collapsed && chatCount > 0 ? (
            <Typography.Paragraph className="text-muted" style={typeScale.caption}>
              {`(${format.number(chatCount)})`}
            </Typography.Paragraph>
          ) : null}
          {showUnread ? <FolderUnreadMark count={unread} muted={unreadMuted} agent={unreadAgent} /> : null}
          {custom || project ? (
            <FolderIcon size={14} color={muted} strokeWidth={2} />
          ) : (
            <Animated.View
              style={{
                transform: [{ rotate: collapsed ? "0deg" : OPEN_ROTATION }],
                transitionProperty: "transform",
                transitionDuration: reducedMotion ? 0 : 120,
                transitionTimingFunction: cubicBezier(0.23, 1, 0.32, 1),
              }}
            >
              <ChevronRight size={14} color={muted} strokeWidth={2.2} style={MIRROR_IN_RTL} />
            </Animated.View>
          )}
        </Pressable>
        <MenuView
          actions={actions}
          onPressAction={({ nativeEvent }) => {
            const action = nativeEvent.event;
            if (action.startsWith("nest:"))
              void run({ type: "nest", sectionId: id, parentId: action.slice(5) || null, beforeSectionId: null });
            else if ((action === "up" || action === "down") && nested)
              void run({
                type: "nest",
                sectionId: id,
                parentId,
                beforeSectionId:
                  action === "up" ? (siblings[visibleIndex - 1] ?? null) : (siblings[visibleIndex + 2] ?? null),
              });
            else if (action === "up" || action === "down")
              void run({
                type: "move",
                sectionId: id,
                direction: action,
                steps: Math.abs(
                  index -
                    (layout?.order.indexOf(visibleSectionIds[visibleIndex + (action === "up" ? -1 : 1)] ?? id) ??
                      index),
                ),
              });
            projectTools.run(action);
            if (action === "rename") router.push({ pathname: "/section-form", params: { serverId, sectionId: id } });
            if (action === "new-inside") {
              if (collapsed) onToggle(id);
              router.push({ pathname: "/section-form", params: { serverId, parentId: id } });
            }
            if (action === "delete")
              Alert.alert(t("mobile.agent.section.deleteTitle", { name }), t("mobile.agent.section.deleteBody"), [
                { text: t("common.cancel"), style: "cancel" },
                {
                  text: t("common.delete"),
                  style: "destructive",
                  onPress: () => void run({ type: "delete", sectionId: id }),
                },
              ]);
          }}
        >
          <View
            accessible
            accessibilityRole="button"
            accessibilityLabel={t("mobile.agent.section.options", { name })}
            className="size-8 items-center justify-center"
            hitSlop={8}
          >
            <Ellipsis size={18} color={muted} />
          </View>
        </MenuView>
      </View>
      {collapsed && working > 0 ? <FolderWorkingBar /> : null}
      {empty && !collapsed ? (
        <Typography.Paragraph className="pb-2 text-muted" style={typeScale.preview}>
          {t("mobile.agent.section.empty")}
        </Typography.Paragraph>
      ) : null}
    </View>
  );
});
