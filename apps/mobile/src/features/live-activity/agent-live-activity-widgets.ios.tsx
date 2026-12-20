import { isDynamicRecord } from "@codebot/contracts/runtime-values";
import type { AgentLiveActivityProps } from "@codebot/team-client/live-activity-props";
import { HStack, Image, Link, Spacer, Text, VStack, ZStack } from "@expo/ui/swift-ui";
import {
  activityBackgroundTint,
  background,
  buttonStyle,
  clipShape,
  fixedSize,
  font,
  foregroundStyle,
  frame,
  layoutPriority,
  lineLimit,
  monospacedDigit,
  padding,
  privacySensitive,
  resizable,
  shapes,
  widgetURL,
} from "@expo/ui/swift-ui/modifiers";
import {
  FilterMode,
  ImageFormat,
  MipmapMode,
  PaintStyle,
  Skia,
  StrokeCap,
  StrokeJoin,
} from "@shopify/react-native-skia";
import { Directory, File, Paths } from "expo-file-system";
import {
  LiveActivity,
  type LiveActivityEnvironment,
  type LiveActivityLayout,
  type PushTokenEvent,
  widgetsDirectory,
} from "expo-widgets";
import ExpoWidgetsModule from "expo-widgets/build/ExpoWidgets";
import type { ReactElement } from "react";
import { PLUSH_STYLE, renderPlushPicture } from "@/features/agents/model/plush/plush-picture";
import type { AgentLiveActivityLoader, AgentLiveActivityNative } from "./agent-live-activity.types";
import { openSealedLiveActivity } from "./model/live-activity-open";
import type { LiveActivityInstance } from "./model/live-activity-sync";

/** `robot`: the pictures of the robot icon are in `dir`. */
type AgentLiveActivityLayoutProps = AgentLiveActivityProps & { dir: string; robot: boolean };

function agentLiveActivityLayout(
  props: AgentLiveActivityLayoutProps,
  environment: LiveActivityEnvironment,
): LiveActivityLayout {
  "widget";
  const stale = environment.isStale === true;
  const tint = stale ? "#8E8E93" : props.tint;
  const islandTint = stale ? tint : (props.compactTint ?? tint);
  const bannerTint = islandTint === "#FFFFFF" && environment.colorScheme === "light" ? "#1C1C1E" : islandTint;
  const label = stale ? props.staleLabel : props.label;
  const detail = stale ? props.staleDetail : props.detail;
  const secondary = { type: "hierarchical", style: "secondary" } as const;
  const rows = stale ? [] : props.rows;
  const buttons = stale ? [] : props.buttons;
  const photo = (file: string, size: number, key?: string) =>
    file ? (
      <Image
        key={key}
        uiImage={props.dir + file}
        modifiers={
          file.indexOf("avatar-bloub-") === 0
            ? [resizable(), frame({ width: size, height: size })]
            : [resizable(), frame({ width: size, height: size }), clipShape("circle")]
        }
      />
    ) : (
      <Image key={key} systemName={props.symbol} color={tint} size={size * 0.7} />
    );
  const avatar = (size: number) => photo(props.avatar, size);
  /** The robot of the agent list in the app: the running subagents. SF Symbols has no robot. */
  const robot = (size: number, dark: boolean) =>
    props.robot ? (
      <Image
        uiImage={`${props.dir}icon-robot-${dark ? "dark" : "light"}.png`}
        modifiers={[resizable(), frame({ width: size, height: size })]}
      />
    ) : (
      <Image systemName="arrow.triangle.branch" size={size * 0.85} color={dark ? "#42A0FF" : "#5B52DF"} />
    );
  const waitSymbol =
    props.mode === "question"
      ? "questionmark"
      : props.mode === "approval"
        ? "checkmark.shield.fill"
        : props.mode === "takeover"
          ? "cursorarrow"
          : "";
  const islandAvatar = (size: number) =>
    waitSymbol && !stale ? (
      <ZStack alignment="bottomTrailing" modifiers={[frame({ width: size + 4, height: size + 3 })]}>
        <HStack modifiers={[frame({ width: size + 4, height: size + 3, alignment: "topLeading" })]}>
          {avatar(size)}
        </HStack>
        <Image
          systemName={waitSymbol}
          color="#000000"
          size={5.5}
          modifiers={[
            frame({ width: 9, height: 9 }),
            background("#FF9F0A", shapes.circle()),
            padding({ all: 1.5 }),
            background("#000000", shapes.circle()),
          ]}
        />
      </ZStack>
    ) : (
      avatar(size)
    );
  /**
   * The `.small` activity family: CarPlay, the Apple Watch Smart Stack and the Mac menu bar. A driver must read it at
   * a glance: three lines of large, high-contrast text (who, the state, one short line), no buttons or links, and no
   * timers that change each second. The tap opens the app through `widgetURL`.
   */
  const glance = () => {
    const dark = environment.colorScheme !== "light";
    const stateColor = waitSymbol && !stale ? tint : bannerTint;
    const textColor = dark ? "#FFFFFF" : "#000000";
    const lineColor = dark ? "#EBEBF5" : "#3C3C43";
    const computers = props.computers ?? [];
    const crewTotal =
      computers.reduce((total, computer) => total + computer.agentCount, 0) + (props.computersMoreAgents ?? 0);
    const crewMode = !stale && props.mode === "working" && computers.length > 0;
    const name =
      crewMode && crewTotal > 1 ? `${crewTotal} agents` : stale && props.computers ? props.appName : props.title;
    const line = crewMode && crewTotal > 1 ? props.title : detail;
    return (
      <VStack
        alignment="leading"
        spacing={2}
        modifiers={[padding({ horizontal: 12, vertical: 8 }), widgetURL(props.tapUrl)]}
      >
        <HStack spacing={8}>
          {avatar(26)}
          <Text
            modifiers={[
              font({ size: 17, weight: "bold" }),
              foregroundStyle(textColor),
              lineLimit(1),
              privacySensitive(),
            ]}
          >
            {name}
          </Text>
          <Spacer />
        </HStack>
        <HStack spacing={5}>
          <Image systemName={props.symbol} color={stateColor} size={15} />
          <Text modifiers={[font({ size: 16, weight: "semibold" }), foregroundStyle(stateColor), lineLimit(1)]}>
            {label}
          </Text>
          <Spacer />
        </HStack>
        {line ? (
          <Text modifiers={[font({ size: 15 }), foregroundStyle(lineColor), lineLimit(1), privacySensitive()]}>
            {line.replace(/[*_`#>~[\]]/g, "")}
          </Text>
        ) : null}
      </VStack>
    );
  };
  /**
   * The summary modes with the new data: the working agents grouped by computer, each with its dev servers.
   * (Crew-spec: ~/CodeBot-Work/live-activity-looks/crew-spec.md.) Without `computers`, an older Mac app, the other
   * layout below draws `rows`.
   */
  const crew = () => {
    const computers = props.computers ?? [];
    const dark = environment.colorScheme !== "light";
    const palettes = {
      dark: {
        primary: "#FFFFFF",
        secondary: "#DCDCDC",
        muted: "#979797",
        dim: "#6A6A6A",
        hairline: "#FFFFFF12",
        accent: "#42A0FF",
        running: "#31CF76",
        starting: "#FF9412",
        failed: "#FF6069",
        background: "#212121",
      },
      light: {
        primary: "#141414",
        secondary: "#141414B8",
        muted: "#141414A3",
        dim: "#14141457",
        hairline: "#14141414",
        accent: "#5B52DF",
        running: "#32A85D",
        starting: "#C58A23",
        failed: "#B02A2F",
        background: "#FFFFFF",
      },
    };
    const colors = dark ? palettes.dark : palettes.light;
    const noun = (count: number, one: string, other: string) => `${count} ${count === 1 ? one : other}`;
    const startOf = (agent: { startedAt: number }) => (agent.startedAt > 0 ? agent.startedAt : 9e15);
    const byStart = (a: { startedAt: number; name: string }, b: { startedAt: number; name: string }) =>
      startOf(a) - startOf(b) || a.name.localeCompare(b.name);
    const ordered = computers
      .map((computer) => ({ ...computer, agents: computer.agents.slice().sort(byStart) }))
      .sort((a, b) => {
        const first = (computer: typeof a) => (computer.agents[0] ? startOf(computer.agents[0]) : 9e15);
        return first(a) - first(b) || a.name.localeCompare(b.name);
      });
    const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
    const moreComputers = props.computersMore ?? 0;
    const agentTotal = sum(ordered.map((computer) => computer.agentCount)) + (props.computersMoreAgents ?? 0);
    const subagentTotal = sum(ordered.map((computer) => computer.subagentCount)) + (props.computersMoreSubagents ?? 0);
    const serverTotal = sum(ordered.map((computer) => computer.serverCount)) + (props.computersMoreServers ?? 0);
    const symbolOf = (name: string) =>
      /mini/i.test(name)
        ? "macmini"
        : /studio/i.test(name)
          ? "macstudio"
          : /book|laptop/i.test(name)
            ? "laptopcomputer"
            : "desktopcomputer";
    const agentUrl = (computerId: string, agentId: string) =>
      computerId && agentId
        ? `codebot://live-activity?server=${encodeURIComponent(computerId)}&agent=${encodeURIComponent(agentId)}`
        : props.listUrl;
    // The folding rule of the spec: at most 3 groups (else 2 and a footer), the rows in rounds over the groups.
    const fold = (island: boolean) => {
      const total = ordered.length + moreComputers;
      const groups = total > 3 ? ordered.slice(0, 2) : ordered;
      const hidden = total > 3 ? ordered.slice(2) : [];
      const footer =
        total > 3
          ? {
              computers: hidden.length + moreComputers,
              agents: sum(hidden.map((computer) => computer.agentCount)) + (props.computersMoreAgents ?? 0),
              servers: sum(hidden.map((computer) => computer.serverCount)) + (props.computersMoreServers ?? 0),
            }
          : null;
      const headed = groups.map(
        (computer) =>
          computer.name !== "" || computer.servers.length > 0 || computer.agentCount > computer.agents.length,
      );
      const budget =
        (island ? 108 : 142) - sum(headed.map((has) => (has ? 18 : 0))) - (groups.length - 1) * 6 - (footer ? 18 : 0);
      const rowHeight = island ? 22 : 24;
      let left = Math.max(0, Math.floor(budget / rowHeight));
      const shown = groups.map(() => 0);
      for (let progress = true; progress && left > 0; ) {
        progress = false;
        groups.forEach((computer, index) => {
          if (left > 0 && (shown[index] ?? 0) < computer.agents.length) {
            shown[index] = (shown[index] ?? 0) + 1;
            left -= 1;
            progress = true;
          }
        });
      }
      return { groups, footer, shown, total };
    };
    const group = (computer: (typeof ordered)[number], rows: number, total: number, island: boolean, key: string) => {
      const c = island ? palettes.dark : colors;
      const hiddenAgents = computer.agentCount - rows;
      const maxServers = total <= 2 ? 3 : 2;
      const servers = computer.servers.slice(0, maxServers);
      const hiddenServers = computer.serverCount - servers.length;
      const headed = computer.name !== "" || servers.length > 0 || hiddenAgents > 0;
      return (
        <VStack key={key} alignment="leading" spacing={0}>
          {headed ? (
            <HStack spacing={6} modifiers={[frame({ height: 18 })]}>
              {computer.name !== "" ? <Image systemName={symbolOf(computer.name)} size={15} color={c.muted} /> : null}
              {computer.name !== "" ? (
                <Text
                  modifiers={[
                    font({ size: 13, weight: "semibold" }),
                    foregroundStyle(c.muted),
                    lineLimit(1),
                    layoutPriority(2),
                  ]}
                >
                  {computer.name}
                </Text>
              ) : null}
              {hiddenAgents > 0 ? (
                <Text
                  modifiers={[
                    font({ size: 12, weight: "medium" }),
                    foregroundStyle(c.dim),
                    lineLimit(1),
                    layoutPriority(1),
                  ]}
                >
                  {`+${noun(hiddenAgents, "agent", "agents")}`}
                </Text>
              ) : null}
              {computer.agentCount > 1 && computer.subagentCount > 0 ? (
                <HStack spacing={3} modifiers={[fixedSize({ horizontal: true })]}>
                  {robot(13, island || dark)}
                  <Text
                    modifiers={[font({ size: 12, weight: "semibold" }), monospacedDigit(), foregroundStyle(c.muted)]}
                  >
                    {String(computer.subagentCount)}
                  </Text>
                </HStack>
              ) : null}
              <Spacer />
              <HStack spacing={9}>
                {servers.map((server, index) => (
                  <HStack key={`${index}:${server.name}`} spacing={4}>
                    <Image
                      systemName="circle.fill"
                      size={6}
                      color={
                        server.status === "failed" ? c.failed : server.status === "starting" ? c.starting : c.running
                      }
                    />
                    <Text
                      modifiers={[font({ size: 12, weight: "semibold" }), foregroundStyle(c.primary), lineLimit(1)]}
                    >
                      {server.name}
                    </Text>
                    {total <= 2 && server.port > 0 ? (
                      <Text
                        modifiers={[
                          font({ size: 12, weight: "medium", design: "monospaced" }),
                          foregroundStyle(c.muted),
                          lineLimit(1),
                        ]}
                      >
                        {`:${server.port}`}
                      </Text>
                    ) : null}
                  </HStack>
                ))}
                {hiddenServers > 0 ? (
                  <Text
                    modifiers={[font({ size: 12, weight: "semibold" }), foregroundStyle(c.muted)]}
                  >{`+${hiddenServers}`}</Text>
                ) : null}
              </HStack>
            </HStack>
          ) : null}
          {computer.agents.slice(0, rows).map((agent, index) => (
            <Link
              key={`${index}:${agent.id}`}
              destination={agentUrl(computer.id, agent.id)}
              modifiers={[buttonStyle("plain")]}
            >
              <HStack spacing={8} modifiers={[frame({ height: island ? 22 : 24 })]}>
                {photo(agent.avatar, island ? 20 : 22)}
                <Text
                  modifiers={[
                    font({ size: island ? 13.5 : 14, weight: "semibold" }),
                    foregroundStyle(c.primary),
                    lineLimit(1),
                    fixedSize({ horizontal: true }),
                  ]}
                >
                  {agent.name}
                </Text>
                <Text
                  modifiers={[
                    font({ size: island ? 12.5 : 13 }),
                    foregroundStyle(c.muted),
                    lineLimit(1),
                    privacySensitive(),
                  ]}
                >
                  {agent.task}
                </Text>
                <Spacer />
                {agent.subagents > 0 ? (
                  <HStack spacing={3} modifiers={[fixedSize({ horizontal: true })]}>
                    {robot(15, island || dark)}
                    <Text
                      modifiers={[
                        font({ size: 13, weight: "semibold" }),
                        monospacedDigit(),
                        foregroundStyle(c.primary),
                      ]}
                    >
                      {String(agent.subagents)}
                    </Text>
                  </HStack>
                ) : null}
                {agent.startedAt > 0 ? (
                  <Text
                    timerInterval={{
                      lower: new Date(agent.startedAt * 1000),
                      upper: new Date(agent.startedAt * 1000 + 100 * 3_600_000),
                    }}
                    countsDown={false}
                    modifiers={[
                      font({ size: 13, weight: "medium" }),
                      monospacedDigit(),
                      foregroundStyle(c.secondary),
                      frame({ minWidth: 38, alignment: "trailing" }),
                    ]}
                  />
                ) : null}
              </HStack>
            </Link>
          ))}
        </VStack>
      );
    };
    const groups = (island: boolean) => {
      const c = island ? palettes.dark : colors;
      const { groups: listed, footer, shown, total } = fold(island);
      const parts: ReactElement[] = [];
      listed.forEach((computer, index) => {
        if (index > 0) {
          parts.push(
            <HStack
              key={`line:${index}`}
              modifiers={[
                frame({ maxWidth: 10_000, minHeight: 0.5, maxHeight: 0.5 }),
                background(c.hairline),
                padding({ vertical: 3 }),
              ]}
            >
              <Spacer />
            </HStack>,
          );
        }
        parts.push(group(computer, shown[index] ?? 0, total, island, `group:${index}`));
      });
      if (footer) {
        parts.push(
          <Text
            key="footer"
            modifiers={[
              font({ size: 12, weight: "semibold" }),
              foregroundStyle(c.muted),
              lineLimit(1),
              frame({ height: 18 }),
            ]}
          >
            {`+${noun(footer.computers, "more computer", "more computers")}, ${noun(footer.agents, "agent", "agents")}, ${noun(footer.servers, "server", "servers")}`}
          </Text>,
        );
      }
      return parts;
    };
    const flat = ordered.flatMap((computer) => computer.agents);
    const lead = (
      <HStack spacing={5} modifiers={[padding({ leading: 8 })]}>
        <Image systemName="sparkles" size={14} color={palettes.dark.accent} />
        <Text modifiers={[font({ size: 13.5, weight: "semibold" }), foregroundStyle("#FFFFFF"), lineLimit(1)]}>
          {noun(agentTotal, "agent", "agents")}
        </Text>
        {subagentTotal > 0 ? (
          <HStack spacing={3}>
            {robot(15, true)}
            <Text
              modifiers={[
                font({ size: 13.5, weight: "semibold" }),
                foregroundStyle(palettes.dark.secondary),
                lineLimit(1),
              ]}
            >
              {String(subagentTotal)}
            </Text>
          </HStack>
        ) : null}
      </HStack>
    );
    const trail =
      serverTotal > 0 ? (
        <HStack spacing={5} modifiers={[padding({ trailing: 8 })]}>
          <Image systemName="server.rack" size={14} color={palettes.dark.muted} />
          <Text modifiers={[font({ size: 13.5, weight: "semibold" }), foregroundStyle("#FFFFFF"), lineLimit(1)]}>
            {noun(serverTotal, "server", "servers")}
          </Text>
        </HStack>
      ) : null;
    const twoComputers = ordered.length === 2 && moreComputers === 0;
    const card = (
      <VStack
        alignment="leading"
        spacing={0}
        modifiers={[
          padding({ horizontal: 14, vertical: 8 }),
          activityBackgroundTint(colors.background),
          widgetURL(props.tapUrl),
        ]}
      >
        {groups(false)}
      </VStack>
    );
    return {
      banner: card,
      bannerSmall: glance(),
      compactLeading: (
        <HStack spacing={-8} modifiers={[padding({ leading: 6 }), widgetURL(props.tapUrl)]}>
          {flat.slice(0, 3).map((agent, index) => photo(agent.avatar, 20, `${index}:${agent.id}`))}
        </HStack>
      ),
      compactTrailing: twoComputers ? (
        <VStack spacing={0} modifiers={[padding({ trailing: 6 })]}>
          {ordered.map((computer) => (
            <HStack key={computer.id || computer.name} spacing={3}>
              <Image systemName={symbolOf(computer.name)} size={12} color={palettes.dark.muted} />
              <Text modifiers={[font({ size: 13, weight: "semibold" }), foregroundStyle("#FFFFFF"), lineLimit(1)]}>
                {String(computer.agentCount)}
              </Text>
            </HStack>
          ))}
        </VStack>
      ) : (
        <HStack spacing={3} modifiers={[padding({ trailing: 6 })]}>
          <Text modifiers={[font({ size: 15, weight: "semibold" }), foregroundStyle("#FFFFFF"), lineLimit(1)]}>
            {String(agentTotal)}
          </Text>
          {subagentTotal > 0 ? robot(13, true) : null}
          {subagentTotal > 0 ? (
            <Text
              modifiers={[
                font({ size: 13, weight: "semibold" }),
                foregroundStyle(palettes.dark.secondary),
                lineLimit(1),
              ]}
            >
              {String(subagentTotal)}
            </Text>
          ) : null}
        </HStack>
      ),
      minimal: <HStack modifiers={[widgetURL(props.tapUrl)]}>{islandAvatar(22)}</HStack>,
      expandedLeading: lead,
      expandedTrailing: trail,
      expandedBottom: (
        <VStack
          alignment="leading"
          spacing={0}
          modifiers={[padding({ horizontal: 12, bottom: 8 }), widgetURL(props.tapUrl)]}
        >
          {groups(true)}
        </VStack>
      ),
    };
  };
  const agents = stale ? [] : props.agents;
  const photos = (size: number) => (
    <HStack spacing={-size * 0.3}>{agents.slice(0, 3).map((agent) => photo(agent.avatar, size, agent.url))}</HStack>
  );
  const agentList = (lines: number, size: number) => {
    const shown = props.moreLabel ? lines - 1 : lines;
    return (
      <VStack alignment="leading" spacing={size > 24 ? 6 : 4}>
        {agents.slice(0, shown).map((agent) => (
          <Link key={agent.url} destination={agent.url}>
            <HStack spacing={10}>
              {photo(agent.avatar, size)}
              <Text modifiers={[font({ size: 15, weight: "semibold" }), lineLimit(1)]}>{agent.name}</Text>
              <Spacer />
              <Text modifiers={[font({ size: 15, weight: "medium" }), foregroundStyle(secondary)]}>
                {String(agent.count)}
              </Text>
              <Image systemName="chevron.right" color="#8E8E93" size={12} />
            </HStack>
          </Link>
        ))}
        {props.moreLabel ? (
          <Link destination={props.listUrl}>
            <HStack>
              <Text modifiers={[font({ size: 14, weight: "medium" }), foregroundStyle(secondary)]}>
                {props.moreLabel}
              </Text>
              <Spacer />
            </HStack>
          </Link>
        ) : null}
      </VStack>
    );
  };
  const status = (color: string) => (
    <HStack spacing={5}>
      <Image systemName={props.symbol} color={color} size={13} />
      <Text modifiers={[font({ size: 14, weight: "semibold" }), foregroundStyle(color), lineLimit(1)]}>{label}</Text>
    </HStack>
  );
  /** An old summary does not say "2 agents working": it says when it was true. */
  const title = (size: number) =>
    stale && props.computers && props.updatedAt ? (
      <HStack spacing={4}>
        <Text modifiers={[font({ size, weight: "semibold" }), lineLimit(1)]}>Last update</Text>
        <Text
          date={new Date(props.updatedAt * 1000)}
          dateStyle="time"
          modifiers={[font({ size, weight: "semibold" }), lineLimit(1)]}
        />
      </HStack>
    ) : (
      <Text modifiers={[font({ size, weight: "semibold" }), lineLimit(1), privacySensitive()]}>{props.title}</Text>
    );
  const text = (
    <VStack alignment="leading" spacing={3}>
      {rows.length > 1 ? (
        rows.map((row) => (
          <HStack key={row.name} spacing={6}>
            <Text modifiers={[font({ size: 15, weight: "semibold" }), lineLimit(1)]}>{row.name}</Text>
            <Text
              markdownEnabled
              modifiers={[font({ size: 15 }), foregroundStyle(secondary), lineLimit(1), privacySensitive()]}
            >
              {row.text}
            </Text>
          </HStack>
        ))
      ) : (
        <VStack alignment="leading" spacing={2}>
          {title(16)}
          <Text
            markdownEnabled={!stale && props.detailMarkdown === true}
            modifiers={[
              font({ size: 14 }),
              foregroundStyle(secondary),
              lineLimit(props.detailLines),
              privacySensitive(),
            ]}
          >
            {detail}
          </Text>
        </VStack>
      )}
    </VStack>
  );
  const footer =
    props.footer && !stale ? (
      <Text modifiers={[font({ size: 13 }), foregroundStyle(secondary), lineLimit(1)]}>{props.footer}</Text>
    ) : null;
  const actions = (island: boolean) =>
    buttons.length > 0 ? (
      <HStack spacing={8}>
        {buttons.map((button) => {
          const solid = island && button.prominent;
          return (
            <Link key={button.url} destination={button.url} modifiers={[buttonStyle("plain")]}>
              <HStack
                modifiers={[
                  frame({ maxWidth: 10_000 }),
                  padding({ horizontal: 10, vertical: 8 }),
                  background(solid ? "#FFFFFF" : button.prominent ? "#7878805C" : "#7878803D", shapes.capsule()),
                ]}
              >
                <Text
                  modifiers={[
                    font({ size: 15, weight: "semibold" }),
                    foregroundStyle(solid ? "#000000" : { type: "hierarchical", style: "primary" }),
                    lineLimit(1),
                  ]}
                >
                  {button.label}
                </Text>
              </HStack>
            </Link>
          );
        })}
      </HStack>
    ) : null;
  const tapLink = (key: string, content: ReactElement) => (
    <Link key={key} destination={props.tapUrl} modifiers={[buttonStyle("plain")]}>
      {content}
    </Link>
  );
  if (!stale && props.mode === "working" && (props.computers?.length ?? 0) > 0) return crew();
  return {
    banner: (
      <VStack
        alignment="leading"
        spacing={10}
        modifiers={[padding({ horizontal: 16, vertical: 14 }), widgetURL(props.tapUrl)]}
      >
        <HStack>
          {status(waitSymbol ? tint : bannerTint)}
          <Spacer />
          <Text modifiers={[font({ size: 13, weight: "medium" }), foregroundStyle(secondary)]}>{props.appName}</Text>
        </HStack>
        {agents.length > 0 ? (
          agentList(3, 26)
        ) : (
          <HStack alignment="top" spacing={12}>
            {avatar(44)}
            <VStack alignment="leading" spacing={4}>
              {text}
              {footer}
            </VStack>
            <Spacer />
          </HStack>
        )}
        {actions(false)}
      </VStack>
    ),
    bannerSmall: glance(),
    compactLeading: (
      <HStack modifiers={[padding({ leading: 6 }), widgetURL(props.tapUrl)]}>
        {agents.length > 0 ? photos(20) : islandAvatar(22)}
      </HStack>
    ),
    compactTrailing: (
      <HStack modifiers={[padding({ trailing: 6 })]}>
        <Text modifiers={[font({ size: 15, weight: "semibold" }), foregroundStyle(islandTint), lineLimit(1)]}>
          {stale ? "…" : props.compact}
        </Text>
      </HStack>
    ),
    minimal: <HStack modifiers={[widgetURL(props.tapUrl)]}>{islandAvatar(22)}</HStack>,
    expandedLeading: (
      <HStack modifiers={[padding({ leading: 8, top: 6 })]}>
        {tapLink("state", status(waitSymbol ? tint : islandTint))}
      </HStack>
    ),
    expandedTrailing: (
      <HStack modifiers={[padding({ trailing: 8, top: 6 })]}>{footer ? tapLink("count", footer) : null}</HStack>
    ),
    expandedBottom: (
      <VStack
        alignment="leading"
        spacing={12}
        modifiers={[padding({ horizontal: 8, top: 6, bottom: 8 }), widgetURL(props.tapUrl)]}
      >
        {agents.length > 0
          ? agentList(3, 22)
          : tapLink(
              "content",
              <HStack alignment="top" spacing={12}>
                {avatar(44)}
                {text}
                <Spacer />
              </HStack>,
            )}
        {actions(true)}
      </VStack>
    ),
  };
}

const ACTIVITY_NAME = "AgentActivity";
const AVATAR_PREFIX = "avatar-";
const AVATAR_PIXELS = 132;
const AVATAR_EXTENSIONS: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
const STYLE_FILE = "plush-style.txt";
/** The `bot` icon of lucide, as `AgentRunningBadge` shows it, on a grid of 24. */
const ROBOT_PATH =
  "M12 8V4H8M6 8h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2zM2 14h2M20 14h2M15 13v2M9 13v2";
const ROBOT_PIXELS = 72;
const ROBOT_COLORS = { dark: "#42A0FF", light: "#5B52DF" } as const;

/** Draws the robot icon into the shared folder of the widget. */
function saveRobot(directory: string): boolean {
  try {
    const path = Skia.Path.MakeFromSVGString(ROBOT_PATH);
    if (!path) return false;
    for (const [name, color] of Object.entries(ROBOT_COLORS)) {
      const file = new File(directory, `icon-robot-${name}.png`);
      if (file.exists) continue;
      const surface = Skia.Surface.Make(ROBOT_PIXELS, ROBOT_PIXELS);
      if (!surface) return false;
      const paint = Skia.Paint();
      paint.setAntiAlias(true);
      paint.setStyle(PaintStyle.Stroke);
      paint.setStrokeWidth(2);
      paint.setStrokeCap(StrokeCap.Round);
      paint.setStrokeJoin(StrokeJoin.Round);
      paint.setColor(Skia.Color(color));
      const canvas = surface.getCanvas();
      canvas.scale(ROBOT_PIXELS / 24, ROBOT_PIXELS / 24);
      canvas.drawPath(path, paint);
      surface.flush();
      file.writeSync(surface.makeImageSnapshot().encodeToBase64(ImageFormat.PNG), { encoding: "base64" });
    }
    return true;
  } catch {
    return false;
  }
}

function fittedAvatar(data: string, extension: string): { data: string; extension: string } | null {
  const image = Skia.Image.MakeImageFromEncoded(Skia.Data.fromBase64(data));
  if (!image) return null;
  const side = Math.min(image.width(), image.height());
  if (image.width() === image.height() && side <= AVATAR_PIXELS) return { data, extension };
  const pixels = Math.min(side, AVATAR_PIXELS);
  const surface = Skia.Surface.Make(pixels, pixels);
  if (!surface) return null;
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  surface
    .getCanvas()
    .drawImageRectOptions(
      image,
      Skia.XYWHRect((image.width() - side) / 2, (image.height() - side) / 2, side, side),
      Skia.XYWHRect(0, 0, pixels, pixels),
      FilterMode.Linear,
      MipmapMode.Linear,
      paint,
    );
  surface.flush();
  return { data: surface.makeImageSnapshot().encodeToBase64(ImageFormat.PNG), extension: "png" };
}

function removeOldAvatars(directory: string): void {
  try {
    const style = new File(directory, STYLE_FILE);
    if (style.exists && style.textSync() === PLUSH_STYLE) return;
    for (const entry of new Directory(directory).list()) {
      if (entry instanceof File && entry.name.startsWith(AVATAR_PREFIX)) entry.delete();
    }
    style.writeSync(PLUSH_STYLE);
  } catch {}
}

function composeLayout(constants: {
  dir: string;
  robot: boolean;
  seal: string;
  tag: string;
  fallback: AgentLiveActivityProps | null;
}): string {
  return `(function () {
  var c = ${JSON.stringify(constants)};
  var open = ${String(openSealedLiveActivity)};
  var layout = ${String(agentLiveActivityLayout)};
  return function (props, environment) {
    var shown = props || {};
    var context = environment;
    if (props && typeof props.sealed === "string") {
      var text = c.seal ? open(props.sealed, c.seal, c.tag) : null;
      var opened = null;
      try { opened = text === null ? null : JSON.parse(text); } catch (error) { opened = null; }
      shown = opened || c.fallback || {};
      if (!opened) context = Object.assign({}, environment, { isStale: true });
    }
    return layout(Object.assign({}, shown, { dir: c.dir, robot: c.robot }), context);
  };
})()`;
}

const START_FILE = "live-activity-start.json";

function rememberStart(id: string, startedAt: number): void {
  try {
    new File(Paths.document, START_FILE).writeSync(JSON.stringify({ id, startedAt }));
  } catch {}
}

function savedStart(id: string): number | null {
  try {
    const file = new File(Paths.document, START_FILE);
    if (!file.exists) return null;
    const saved = JSON.parse(file.textSync());
    return isDynamicRecord(saved) && saved.id === id && typeof saved.startedAt === "number" ? saved.startedAt : null;
  } catch {
    return null;
  }
}

/** The time of this state, for the view of an activity that is out of date. */
function dated(props: AgentLiveActivityProps): AgentLiveActivityProps {
  return { ...props, updatedAt: Math.floor(Date.now() / 1000) };
}

function toInstance(
  activity: LiveActivity,
  startedAt: number | null,
  activeIds: () => ReadonlySet<string> | null,
): LiveActivityInstance<AgentLiveActivityProps> {
  return {
    startedAt,
    isActive: () => activeIds()?.has(activity.getId()) ?? true,
    update: (props, staleDate) => activity.update(dated(props), staleDate),
    end: (dismissalPolicy) => activity.end(dismissalPolicy),
    watchPushToken(receive) {
      let stopped = false;
      const subscription = activity.addPushTokenListener((event: PushTokenEvent) => receive(event.pushToken));
      void activity.getPushToken().then(
        (token) => {
          if (!stopped && token) receive(token);
        },
        () => undefined,
      );
      return () => {
        stopped = true;
        subscription.remove();
      };
    },
  };
}

let native: AgentLiveActivityNative | undefined;

export const agentLiveActivity: AgentLiveActivityLoader = () => {
  if (native) return native;
  const dir = widgetsDirectory ?? "";
  if (widgetsDirectory) removeOldAvatars(widgetsDirectory);
  const robot = widgetsDirectory ? saveRobot(widgetsDirectory) : false;
  let factory = new ExpoWidgetsModule.LiveActivityFactory(
    ACTIVITY_NAME,
    composeLayout({ dir, robot, seal: "", tag: "", fallback: null }),
  );
  let layoutKeys = "";
  const activeIds = (): ReadonlySet<string> | null => {
    try {
      return new Set(factory.getInstances().map((instance) => instance.getId()));
    } catch {
      return null;
    }
  };
  native = {
    starter: {
      start: (props, staleDate) => {
        const activity = new LiveActivity(factory.start(JSON.stringify(dated(props)), undefined, staleDate?.getTime()));
        const startedAt = Date.now();
        rememberStart(activity.getId(), startedAt);
        return toInstance(activity, startedAt, activeIds);
      },
      getInstances: () =>
        factory.getInstances().map((native) => {
          const activity = new LiveActivity(native);
          return toInstance(activity, savedStart(activity.getId()), activeIds);
        }),
    },
    setSealKeys(keys, fallback) {
      const next = JSON.stringify([keys, fallback]);
      if (next === layoutKeys) return;
      layoutKeys = next;
      factory = new ExpoWidgetsModule.LiveActivityFactory(
        ACTIVITY_NAME,
        composeLayout({ dir, robot, seal: keys?.seal ?? "", tag: keys?.tag ?? "", fallback }),
      );
    },
    saveAvatar(name, dataUrl) {
      const match = /^data:([a-z/]+);base64,(.+)$/u.exec(dataUrl);
      const extension = match?.[1] ? AVATAR_EXTENSIONS[match[1]] : undefined;
      if (!widgetsDirectory || !match?.[2] || !extension) return null;
      const picture = fittedAvatar(match[2], extension);
      if (!picture) return null;
      const fileName = `${AVATAR_PREFIX}${name}.${picture.extension}`;
      const file = new File(widgetsDirectory, fileName);
      if (!file.exists) file.writeSync(picture.data, { encoding: "base64" });
      return fileName;
    },
    hasAvatar: (fileName) => Boolean(widgetsDirectory) && new File(widgetsDirectory, fileName).exists,
    renderBloub: async (seed, hue, mood, color) =>
      `data:image/png;base64,${await renderPlushPicture({ seed, hue, color, mood, pixels: AVATAR_PIXELS, saturation: 1 })}`,
    removeAvatars(keep) {
      if (!widgetsDirectory) return;
      for (const entry of new Directory(widgetsDirectory).list()) {
        if (entry instanceof File && entry.name.startsWith(AVATAR_PREFIX) && !keep.has(entry.name)) entry.delete();
      }
    },
  };
  return native;
};
