import { avatarHeadColor } from "@codebot/brand/bloub-avatar";
import type { AgentEvent, AvatarColor, DynamicIslandAgentIdentity, TeamRealtimeEvent } from "@codebot/contracts/ipc";
import { TEAM_API_ROUTES } from "@codebot/contracts/team-api-routes";
import {
  LIVE_ACTIVITY_PUSH_ROUTES,
  type LiveActivityComputer,
  type LiveActivityComputerRequest,
  type LiveActivityPushRegistration,
} from "@codebot/contracts/team-protocol/live-activity-push-v1";
import type { TeamProtocolV2Json } from "@codebot/contracts/team-protocol/v2";
import type { MobileTextKey, MobileTranslate } from "@codebot/i18n/mobile";
import { redactText } from "@codebot/logging";
import { DynamicIslandCoordinator } from "@codebot/team-client/dynamic-island-coordinator";
import {
  type AgentLiveActivityProps,
  fitLiveActivityProps,
  LIVE_ACTIVITY_LIST_URL,
  LIVE_ACTIVITY_MOODS,
  type LiveActivityAction,
  type LiveActivityMood,
  liveActivityBloubFile,
  liveActivityBloubName,
  liveActivityFileName,
  liveActivityIslandText,
  liveActivityView,
} from "@codebot/team-client/live-activity-props";
import { encodeLiveActivityBytes } from "@codebot/team-client/live-activity-seal";
import {
  type LiveActivitySummaryServer,
  liveActivityLocalComputer,
  liveActivitySummaryProps,
} from "@codebot/team-client/live-activity-summary";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert } from "react-native";
import { showFailureAlert } from "@/features/analytics/failure-reports";
import { useLiveActivitiesPreference } from "@/features/settings/model/live-activities";
import {
  effectiveServerNotificationSetting,
  useSyncedNotificationLevels,
} from "@/features/settings/model/notification-levels";
import {
  mutedUntil,
  showsInLiveActivity,
  usePushNotificationPreference,
} from "@/features/settings/model/push-notifications";
import { supportLog, supportLogValue } from "@/features/support/model/support-log";
import type { LiveWorkspaceStore } from "@/features/workspace/model/live-workspace-store";
import type { MobileAgent, MobileServer } from "@/features/workspace/model/workspace-types";
import { usePushEnvironment } from "@/shared/lib/push-environment";
import { currentLocale, currentText } from "@/shared/lib/text";
import { agentLiveActivity } from "./agent-live-activity";
import type { AgentLiveActivityNative } from "./agent-live-activity.types";
import { openAppStaleDate, runningSubagents } from "./model/live-activity-counts";
import {
  emptyLiveActivityDismissals,
  type LiveActivityDismissals,
  type LiveActivityFailure,
  loadLiveActivityDismissals,
  sameLiveActivityFailure,
  saveLiveActivityDismissals,
} from "./model/live-activity-dismissals";
import { useLiveActivityHost } from "./model/live-activity-host";
import { liveActivityHostKeys, loadLiveActivitySecret, resetLiveActivitySecret } from "./model/live-activity-keys";
import {
  type LiveActivityRequest,
  onLiveActivityAction,
  resetLiveActivityActions,
  setLiveActivityLinkKeys,
} from "./model/live-activity-link";
import { LiveActivitySync, RESTART_AFTER_MS } from "./model/live-activity-sync";

const STALE_AFTER_BACKGROUND_MS = 5 * 60 * 1000;
const PUBLISH_DELAY_MS = 1000;
const BACKGROUND_PUBLISH_INTERVAL_MS = 1000;
const BLOUBS_PER_PAUSE = 4;
const AWAY_COLOR_MOOD: LiveActivityMood = "idle";
const MAX_TIMER_MS = 2_147_483_647;
/** The app asks each host for its computer (agents, dev servers) at most this often while it is open. */
const COMPUTER_REFRESH_MS = 5000;
/** After a failed or lost request (a short break of the connection, an older Mac app) the next one waits this long. */
const COMPUTER_RETRY_MS = 30 * 1000;
/** A count of subagents older than this is not used. */
const COMPUTER_COUNT_FRESH_MS = 15 * 1000;
/** The open app moves the stale date of an unchanged activity on at this pace (see `openAppStaleDate`). */
const OPEN_APP_REFRESH_MS = 60 * 1000;
/** The answer of a host is used for this long; after that its dev servers are dropped. */
const COMPUTER_FRESH_MS = 2 * 60 * 1000;

interface ComputerEntry {
  at: number;
  computer: LiveActivityComputer | null;
  failedAt: number;
  /** When the request that runs now started. 0: none runs. */
  loadingSince: number;
}

type BloubAgent = Pick<DynamicIslandAgentIdentity, "avatarSeed" | "avatarHue" | "avatarColor">;

interface LiveActivityInput {
  servers: readonly Pick<MobileServer, "id" | "name" | "state">[];
  activeServerId: string | null;
  agents: readonly MobileAgent[];
  liveState: LiveWorkspaceStore;
  foreground: boolean;
  post: (serverId: string, path: string, body: TeamProtocolV2Json) => Promise<void>;
  loadAgentAvatar: (agentId: string, avatarUrl: string, serverId: string) => Promise<string>;
  supportsPush: (serverId: string) => boolean;
  /** The host sends the summary of the modes "Everything working" and "One server" while the app is away. */
  supportsSummaryPush: (serverId: string) => boolean;
  sideThreadOfTurn: (serverId: string, agentId: string, turnId: string) => string | null;
  /**
   * Asks a host for its computer as the summary Live Activity shows it (`/v1/live-activity/computer`): the dev servers,
   * and the task and start of each working agent. An older Mac app fails; the phone then builds the computer itself.
   */
  fetchComputer: (serverId: string, body: LiveActivityComputerRequest) => Promise<LiveActivityComputer | null>;
}

export function useLiveActivity({
  servers,
  activeServerId,
  agents,
  liveState,
  foreground,
  post,
  loadAgentAvatar,
  supportsPush,
  supportsSummaryPush,
  sideThreadOfTurn,
  fetchComputer,
}: LiveActivityInput): (serverId: string, event: AgentEvent | TeamRealtimeEvent) => void {
  const live = useMemo(() => {
    const native = agentLiveActivity();
    return native
      ? { native, coordinator: new DynamicIslandCoordinator(() => liveActivityIslandText(currentText().t)) }
      : null;
  }, []);
  const sync = useRef<LiveActivitySync<AgentLiveActivityProps> | null>(null);
  const [pushToken, setPushToken] = useState<string | null>(null);
  const environment = usePushEnvironment();
  const [activityStartedAt, setActivityStartedAt] = useState<number | null>(null);
  const [secret, setSecret] = useState<Uint8Array | null>(null);
  const secretRef = useRef(secret);
  secretRef.current = secret;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const received = useRef(false);
  const serverIds = useMemo(() => servers.map((server) => server.id), [servers]);
  const serverOrder = useRef<string[]>([]);
  serverOrder.current = activeServerId
    ? [activeServerId, ...serverIds.filter((id) => id !== activeServerId)]
    : [...serverIds];
  const [hidden, setHidden] = useState<ReadonlySet<string> | null>(null);
  const hiddenRef = useRef(hidden);
  hiddenRef.current = hidden;
  const foregroundRef = useRef(foreground);
  foregroundRef.current = foreground;
  const pushServerRef = useRef<string | null>(null);
  const staleDate = useRef<Date | undefined>(undefined);
  const lastPublish = useRef<{ mode: string | null; at: number }>({ mode: null, at: 0 });
  const [resumed, setResumed] = useState(foreground);
  useEffect(() => setResumed(foreground), [foreground]);
  const avatars = useRef(new Map<string, string | null>());
  const [photos, setPhotos] = useState<Readonly<Record<string, string>>>({});
  const agentsRef = useRef(agents);
  agentsRef.current = agents;
  const serversRef = useRef(servers);
  serversRef.current = servers;
  /** The server of the mode "One server". A removed server gives the first one, like the picker in Settings. */
  const pickedServer = useCallback(
    (serverId: string | null): string | null =>
      serverId && serversRef.current.some((server) => server.id === serverId)
        ? serverId
        : (serversRef.current[0]?.id ?? null),
    [],
  );
  const loadAvatarRef = useRef(loadAgentAvatar);
  loadAvatarRef.current = loadAgentAvatar;
  const loadPhotoRef = useRef<(serverId: string, agentId: string, avatarUrl: string) => void>(() => undefined);
  const fetchComputerRef = useRef(fetchComputer);
  fetchComputerRef.current = fetchComputer;
  const supportsPushRef = useRef(supportsPush);
  supportsPushRef.current = supportsPush;
  const computers = useRef(new Map<string, ComputerEntry>());
  const postRef = useRef(post);
  postRef.current = post;
  const sideThreadOfTurnRef = useRef(sideThreadOfTurn);
  sideThreadOfTurnRef.current = sideThreadOfTurn;
  const [request, setRequest] = useState<LiveActivityRequest | null>(null);
  const disposed = useRef(false);
  const registered = useRef<{ serverId: string; key: string } | null>(null);
  const registrationQueue = useRef<Promise<void>>(Promise.resolve());
  const enqueueRegistration = useCallback((run: () => Promise<void>) => {
    registrationQueue.current = registrationQueue.current.then(run).catch(() => undefined);
    return registrationQueue.current;
  }, []);

  const dismissals = useRef<LiveActivityDismissals | null>(null);
  const shownFailures = useRef(new WeakMap<AgentLiveActivityProps, LiveActivityFailure>());
  const savedDismissals = useCallback(() => {
    dismissals.current ??= loadLiveActivityDismissals();
    return dismissals.current;
  }, []);
  const [unacknowledged, setUnacknowledged] = useState<readonly LiveActivityFailure[]>(() =>
    live ? savedDismissals().dismissed : [],
  );
  const updateDismissals = useCallback((next: LiveActivityDismissals) => {
    dismissals.current = next;
    saveLiveActivityDismissals(next);
    setUnacknowledged(next.dismissed);
  }, []);
  const hideDismissedFailures = useCallback(() => {
    if (!live) return;
    for (const failure of savedDismissals().dismissed) {
      live.coordinator.resolveAction({ type: "dismiss-failure", ...failure });
    }
  }, [live, savedDismissals]);

  const syncFor = useCallback(
    (native: AgentLiveActivityNative) => {
      sync.current ??= new LiveActivitySync(native.starter, {
        pushToken: (token, startedAt) => {
          if (disposed.current) return;
          setPushToken(token);
          setActivityStartedAt(startedAt);
        },
        change: (change) => supportLog.add("info", "app", `Live Activity ${change}`),
        failed: (stage, error) =>
          supportLog.add("warn", "app", `Live Activity ${stage} failed: ${supportLogValue(error)}`),
        shown: (props, startedAt) => {
          if (disposed.current) return;
          if (props) supportLog.add("info", "app", `Live Activity shown: ${props.mode}, ${props.title}`);
          const failure = props ? shownFailures.current.get(props) : undefined;
          const pushServer = pushServerRef.current;
          const otherServerPushes = !foregroundRef.current && pushServer !== null && pushServer !== failure?.serverId;
          const shown = failure && startedAt !== null && !otherServerPushes ? { failure, startedAt } : null;
          const saved = savedDismissals();
          if (JSON.stringify(shown) === JSON.stringify(saved.shown)) return;
          updateDismissals({ ...saved, shown });
        },
        dismissed: (startedAt) => {
          if (disposed.current) return;
          const saved = savedDismissals();
          const shown = saved.shown;
          const swiped =
            shown !== null &&
            (startedAt === null || startedAt === shown.startedAt) &&
            Date.now() - shown.startedAt < RESTART_AFTER_MS;
          if (swiped) {
            const known = saved.dismissed.some((failure) => sameLiveActivityFailure(failure, shown.failure));
            updateDismissals({ shown: null, dismissed: known ? saved.dismissed : [...saved.dismissed, shown.failure] });
            hideDismissedFailures();
          }
          void Promise.resolve().then(() => publishRef.current());
        },
      });
      return sync.current;
    },
    [savedDismissals, updateDismissals, hideDismissedFailures],
  );

  const keptAvatars = useRef(0);
  const keepAvatars = useCallback(() => {
    keptAvatars.current = avatars.current.size;
    live?.native.removeAvatars(new Set([...avatars.current.values()].filter((file) => file !== null)));
  }, [live]);

  const publishRef = useRef<() => void>(() => undefined);
  const drawBloub = useCallback(
    async (agent: BloubAgent, mood: LiveActivityMood) => {
      if (!live) return;
      const color = agent.avatarColor ?? null;
      const file = liveActivityBloubFile(agent.avatarSeed, agent.avatarHue, mood, color);
      if (avatars.current.has(file)) return;
      if (live.native.hasAvatar(file)) {
        avatars.current.set(file, file);
        return;
      }
      avatars.current.set(file, null);
      let written: string | null = null;
      try {
        const dataUrl = await live.native.renderBloub(agent.avatarSeed, agent.avatarHue, mood, color);
        if (disposed.current) return;
        const base = liveActivityBloubName(agent.avatarSeed, agent.avatarHue, mood, color);
        written = live.native.saveAvatar(base, dataUrl);
      } catch {}
      avatars.current.set(file, written);
      if (written) publishRef.current();
    },
    [live],
  );

  const bloubFile = useCallback(
    (agent: BloubAgent, mood: LiveActivityMood): string => {
      const file = liveActivityBloubFile(agent.avatarSeed, agent.avatarHue, mood, agent.avatarColor ?? null);
      const saved = avatars.current.get(file);
      if (saved !== undefined) return saved ?? "";
      void drawBloub(agent, mood);
      return avatars.current.get(file) ?? "";
    },
    [drawBloub],
  );

  const drawAwayFace = useCallback(
    (agent: BloubAgent) => {
      const file = awayFaceFile(agent);
      if (!file) return;
      void drawBloub(agent, AWAY_COLOR_MOOD).then(() => {
        const written = avatars.current.get(file);
        if (written) setPhotos((current) => (current[file] === written ? current : { ...current, [file]: written }));
      });
    },
    [drawBloub],
  );

  /** The host answers are cached: ask the hosts again when the last answer is older than 5 seconds. */
  const refreshComputers = useCallback(() => {
    const now = Date.now();
    for (const server of serversRef.current) {
      if (server.state !== "online" || !supportsPushRef.current(server.id)) continue;
      const entry = computers.current.get(server.id) ?? { at: 0, computer: null, failedAt: 0, loadingSince: 0 };
      if (
        now - entry.loadingSince < COMPUTER_RETRY_MS ||
        now - entry.at < COMPUTER_REFRESH_MS ||
        now - entry.failedAt < COMPUTER_RETRY_MS
      )
        continue;
      computers.current.set(server.id, { ...entry, loadingSince: now });
      const request: LiveActivityComputerRequest = {
        serverId: server.id,
        serverName: server.name.slice(0, 60),
        locale: currentLocale(),
      };
      void fetchComputerRef
        .current(server.id, request)
        .then((computer) => {
          const before = computers.current.get(server.id)?.computer ?? null;
          computers.current.set(server.id, { at: Date.now(), computer, failedAt: 0, loadingSince: 0 });
          if (!disposed.current && JSON.stringify(before) !== JSON.stringify(computer)) publishRef.current();
        })
        .catch((error: unknown) => {
          supportLog.add("warn", "app", `Live Activity computer failed: ${supportLogValue(error)}`);
          computers.current.set(server.id, { ...entry, failedAt: Date.now(), loadingSince: 0 });
        });
    }
  }, []);
  const summaryAvatar = useCallback(
    (agent: MobileAgent): string => {
      if (!live) return "";
      if (agent.avatarUrl) {
        const saved = avatars.current.get(photoName(agent.serverId, agent.id, agent.avatarUrl));
        if (saved) return saved;
        if (saved === undefined) loadPhotoRef.current(agent.serverId, agent.id, agent.avatarUrl);
      }
      return bloubFile(agent, "working");
    },
    [live, bloubFile],
  );

  const publishSummary = useCallback(
    (scope: "all" | "server", shownOrder: readonly string[], pickedServerId: string | null, force: boolean) => {
      if (!live) return;
      refreshComputers();
      const summary = summaryServers(
        scope === "server" ? shownOrder.filter((serverId) => serverId === pickedServerId) : shownOrder,
      );
      const props = liveActivitySummaryProps(summary, {
        computers: summary.map(summaryComputer),
        t: currentText().t,
        scope,
        // Never end here: the activity must exist while the app is open, because iOS lets the app start it only in
        // the foreground, and the host push needs its push token to update it when the app is away.
        idle: "idle",
      });
      const mode = props ? `summary:${props.title}:${props.detail}:${JSON.stringify(props.computers ?? null)}` : null;
      const wait = lastPublish.current.at + BACKGROUND_PUBLISH_INTERVAL_MS - Date.now();
      if (!force && !foregroundRef.current && mode === lastPublish.current.mode && wait > 0) {
        timer.current = setTimeout(() => publishRef.current(), wait);
        return;
      }
      lastPublish.current = { mode, at: Date.now() };
      void syncFor(live.native).show(
        props && fitLiveActivityProps(props),
        foregroundRef.current ? openAppStaleDate(Date.now()) : staleDate.current,
      );

      function summaryServers(serverIds: readonly string[]): LiveActivitySummaryServer[] {
        const { activityByServer, subagentCountsByServer } = liveState.get();
        return serverIds.map((serverId) => {
          const muted = live?.coordinator.mutedAgentIds(serverId);
          const activities = activityByServer[serverId] ?? {};
          const counts = subagentCountsByServer[serverId] ?? {};
          const entry = computers.current.get(serverId);
          const hostAgents =
            entry && Date.now() - entry.at < COMPUTER_COUNT_FRESH_MS ? entry.computer?.agents : undefined;
          const agents = agentsRef.current.flatMap((agent) => {
            if (agent.serverId !== serverId || muted?.has(agent.id)) return [];
            const phase = activities[agent.id]?.phase;
            const hostCount = hostAgents?.find((candidate) => candidate.id === agent.id)?.subagents;
            const subagents = runningSubagents(counts[agent.id], hostCount);
            const working = (phase !== undefined && phase !== "waiting") || subagents > 0;
            return working ? [{ id: agent.id, name: agent.name, subagents }] : [];
          });
          return {
            id: serverId,
            name: serversRef.current.find((server) => server.id === serverId)?.name ?? "",
            agents,
          };
        });
      }

      /** The local computer (name, agents), with what the host knows: tasks, start times, dev servers. */
      function summaryComputer(server: LiveActivitySummaryServer): LiveActivityComputer {
        const local = liveActivityLocalComputer(server);
        const entry = computers.current.get(server.id ?? "");
        const host = entry && Date.now() - entry.at < COMPUTER_FRESH_MS ? entry.computer : null;
        const agents = local.agents
          .map((agent) => {
            const known = host?.agents.find((candidate) => candidate.id === agent.id);
            const mobile = agentsRef.current.find(
              (candidate) => candidate.serverId === server.id && candidate.id === agent.id,
            );
            return {
              ...agent,
              avatar: mobile ? summaryAvatar(mobile) : (known?.avatar ?? ""),
              task: known?.task ?? "",
              startedAt: known?.startedAt ?? 0,
            };
          })
          .sort((a, b) => (a.startedAt || Number.MAX_SAFE_INTEGER) - (b.startedAt || Number.MAX_SAFE_INTEGER));
        return {
          ...local,
          agents,
          servers: host?.servers ?? [],
          serverCount: host?.serverCount ?? 0,
        };
      }
    },
    [live, liveState, syncFor, refreshComputers, summaryAvatar],
  );
  const publish = useCallback(
    (force = false) => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      if (!live || disposed.current) return;
      const preference = useLiveActivitiesPreference.getState();
      if (!preference.ready) return;
      if (!preference.enabled) {
        void syncFor(live.native).show(null);
        return;
      }
      if (!received.current) return;
      const hiddenServers = hiddenRef.current;
      if (!hiddenServers) return;
      const phoneSecret = secretRef.current;
      if (!phoneSecret) return;
      const shownOrder = serverOrder.current.filter((serverId) => !hiddenServers.has(serverId));
      if (preference.mode === "everything" || preference.mode === "server") {
        publishSummary(
          preference.mode === "server" ? "server" : "all",
          shownOrder,
          pickedServer(preference.serverId),
          force,
        );
        return;
      }
      const presentation = live.coordinator.presentation(shownOrder);
      const { unreadAgentIds, unreadCounts } = liveState.get();
      const unread = new Set(unreadAgentIds);
      const servers = new Set(shownOrder);
      const props = liveActivityView(presentation, {
        t: currentText().t,
        agentColor: (agent) =>
          avatarHeadColor(agent.avatarSeed, agent.avatarHue, agentAvatarColor(presentation.serverId, agent)),
        avatar,
        unreadAgents: agentsRef.current
          .filter(
            (agent) =>
              unread.has(agent.id) &&
              servers.has(agent.serverId) &&
              !live.coordinator.mutedAgentIds(agent.serverId).has(agent.id),
          )
          .map((agent) => ({
            id: agent.id,
            serverId: agent.serverId,
            name: agent.name,
            avatarSeed: agent.avatarSeed,
            avatarHue: agent.avatarHue,
            avatarUrl: agent.avatarUrl ?? null,
            count: Math.max(1, unreadCounts[agent.id] ?? 1),
          })),
        actionKey: liveActivityHostKeys(phoneSecret, presentation.serverId).keys.action,
        threadId: live.coordinator.requestThreadId(presentation) ?? workingThread(),
        redact: redactText,
      });
      if (avatars.current.size !== keptAvatars.current) keepAvatars();
      const mode = props?.mode ?? null;
      const wait = lastPublish.current.at + BACKGROUND_PUBLISH_INTERVAL_MS - Date.now();
      if (!force && !foregroundRef.current && mode === lastPublish.current.mode && wait > 0) {
        timer.current = setTimeout(() => publish(), wait);
        return;
      }
      lastPublish.current = { mode, at: Date.now() };
      const fitted = props && fitLiveActivityProps(props);
      if (fitted && presentation.mode === "failed") {
        shownFailures.current.set(fitted, {
          serverId: presentation.serverId,
          agentId: presentation.item.agent.id,
          turnId: presentation.item.turnId,
        });
      }
      void syncFor(live.native).show(fitted, foregroundRef.current ? openAppStaleDate(Date.now()) : staleDate.current);

      function workingThread(): string | null {
        const working = live?.coordinator.workingTurn(presentation);
        return working ? sideThreadOfTurnRef.current(presentation.serverId, working.agentId, working.turnId) : null;
      }

      function agentAvatarColor(serverId: string, shown: DynamicIslandAgentIdentity): AvatarColor | null {
        const known = agentsRef.current.find((agent) => agent.serverId === serverId && agent.id === shown.id);
        return known?.avatarColor ?? shown.avatarColor ?? null;
      }

      function avatar(serverId: string, agent: DynamicIslandAgentIdentity, mood: LiveActivityMood): string {
        if (!live) return "";
        const colored = { ...agent, avatarColor: agentAvatarColor(serverId, agent) };
        if (!agent.avatarUrl) {
          drawAwayFace(colored);
          return bloubFile(colored, mood);
        }
        const name = photoName(serverId, agent.id, agent.avatarUrl);
        const saved = avatars.current.get(name);
        if (saved) return saved;
        if (saved === undefined) loadPhotoRef.current(serverId, agent.id, agent.avatarUrl);
        return bloubFile(colored, mood);
      }
    },
    [live, liveState, syncFor, bloubFile, drawAwayFace, keepAvatars, publishSummary, pickedServer],
  );
  publishRef.current = () => {
    if (!foregroundRef.current) publish();
    else timer.current ??= setTimeout(publish, PUBLISH_DELAY_MS);
  };

  const loadPhoto = useCallback(
    (serverId: string, agentId: string, avatarUrl: string) => {
      if (!live) return;
      const name = photoName(serverId, agentId, avatarUrl);
      if (avatars.current.has(name)) return;
      avatars.current.set(name, null);
      void loadAvatarRef
        .current(agentId, avatarUrl, serverId)
        .then((dataUrl) => {
          if (disposed.current) return;
          const file = live.native.saveAvatar(name, dataUrl);
          avatars.current.set(name, file);
          keepAvatars();
          if (!file) return;
          setPhotos((current) => ({ ...current, [name]: file }));
          if (!foregroundRef.current) publish();
          else timer.current ??= setTimeout(publish, PUBLISH_DELAY_MS);
        })
        .catch(() => undefined);
    },
    [live, keepAvatars, publish],
  );
  loadPhotoRef.current = loadPhoto;

  const schedule = useCallback(() => {
    if (!foregroundRef.current) publish();
    else timer.current ??= setTimeout(publish, PUBLISH_DELAY_MS);
  }, [publish]);

  const applyTeamEvent = useCallback(
    (serverId: string, event: AgentEvent | TeamRealtimeEvent) => {
      if (!live || !isAgentEvent(event)) return;
      received.current = true;
      live.coordinator.applyEvent({ serverId, event }, serverId);
      hideDismissedFailures();
      schedule();
    },
    [live, schedule, hideDismissedFailures],
  );

  const acknowledging = useRef(new Set<string>());
  useEffect(() => {
    if (!live || !foreground) return;
    for (const failure of unacknowledged) {
      const key = JSON.stringify([failure.serverId, failure.agentId, failure.turnId]);
      const server = servers.find((candidate) => candidate.id === failure.serverId);
      if (server?.state !== "online" || acknowledging.current.has(key)) continue;
      acknowledging.current.add(key);
      void post(failure.serverId, TEAM_API_ROUTES.agent.failuresAcknowledge(failure.agentId), {
        turnId: failure.turnId,
      })
        .then(
          () => {
            if (disposed.current) return;
            const saved = savedDismissals();
            const dismissed = saved.dismissed.filter((other) => !sameLiveActivityFailure(other, failure));
            updateDismissals({ ...saved, dismissed });
          },
          () => undefined,
        )
        .finally(() => acknowledging.current.delete(key));
    }
  }, [live, foreground, unacknowledged, servers, post, savedDismissals, updateDismissals]);

  useEffect(() => {
    if (!live) return;
    let cancelled = false;
    void loadLiveActivitySecret().then(
      (phoneSecret) => {
        if (cancelled || disposed.current) return;
        setSecret(phoneSecret);
        setLiveActivityLinkKeys((serverId) => liveActivityHostKeys(phoneSecret, serverId).keys.action);
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [live]);

  useEffect(() => {
    if (secret) publish();
  }, [secret, publish]);

  useEffect(() => {
    if (!live || !secret) return;
    const { t } = currentText();
    const keys = activeServerId ? liveActivityHostKeys(secret, activeServerId).keys : null;
    live.native.setSealKeys(
      keys && { seal: encodeLiveActivityBytes(keys.seal), tag: encodeLiveActivityBytes(keys.tag) },
      unreadableProps(t),
    );
  }, [live, secret, activeServerId]);

  useEffect(() => {
    if (!live) return;
    const applyUnread = () => {
      const { unreadAgentIds, unreadCounts } = liveState.get();
      const unread = new Set(unreadAgentIds);
      live.coordinator.retainServers(serverIds);
      for (const serverId of serverIds) {
        live.coordinator.replaceUnreadReplies(
          serverId,
          Object.fromEntries(
            agents
              .filter((agent) => agent.serverId === serverId && unread.has(agent.id))
              .map((agent) => [agent.id, Math.max(1, unreadCounts[agent.id] ?? 1)]),
          ),
        );
      }
      schedule();
    };
    applyUnread();
    let shown = liveState.get();
    return liveState.subscribe(() => {
      const next = liveState.get();
      if (next.unreadAgentIds === shown.unreadAgentIds && next.unreadCounts === shown.unreadCounts) return;
      shown = next;
      applyUnread();
    });
  }, [live, liveState, serverIds, agents, schedule]);

  useEffect(() => (live ? onLiveActivityAction(setRequest) : undefined), [live]);

  useEffect(() => {
    if (!live || !request || !foreground || !resumed) return;
    const { action, command } = request;
    const server = servers.find((candidate) => candidate.id === action.serverId);
    if (server && server.state !== "online") return;
    setRequest(null);
    if (!server) return;
    const perform = () =>
      void performAction(action, post).then(
        () => {
          if (disposed.current) return;
          live.coordinator.resolveAction(action);
          schedule();
        },
        (error: unknown) => {
          if (disposed.current) return;
          const { t, errorMessage } = currentText();
          const [title, fallback] = ACTION_FAILURES[action.type];
          showFailureAlert(error, "other", t(title), errorMessage(error, t(fallback)));
        },
      );
    if (action.type !== "respond-approval" || action.decision !== "accept") {
      perform();
      return;
    }
    const { t } = currentText();
    if (!command) {
      showFailureAlert(
        undefined,
        "other",
        t("mobile.liveActivity.error.decision"),
        t("mobile.liveActivity.requestChanged"),
      );
      return;
    }
    Alert.alert(t("mobile.liveActivity.confirm.title"), command, [
      { text: t("mobile.liveActivity.confirm.cancel"), style: "cancel" },
      { text: t("mobile.liveActivity.confirm.approve"), onPress: perform },
    ]);
  }, [live, request, servers, post, schedule, foreground, resumed]);

  const [modeChoice, setModeChoice] = useState(() => {
    const preference = useLiveActivitiesPreference.getState();
    return preference.ready ? { mode: preference.mode, serverId: preference.serverId } : null;
  });
  const enabled = modeChoice !== null && modeChoice.mode !== "off";
  useEffect(
    () =>
      useLiveActivitiesPreference.subscribe((state, previous) => {
        if (state.ready !== previous.ready || state.mode !== previous.mode || state.serverId !== previous.serverId) {
          setModeChoice(state.ready ? { mode: state.mode, serverId: state.serverId } : null);
          publish(true);
        }
      }),
    [publish],
  );
  useEffect(() => {
    if (!live) return;
    let shown = liveState.get();
    return liveState.subscribe(() => {
      const next = liveState.get();
      if (
        next.activityByServer === shown.activityByServer &&
        next.subagentCountsByServer === shown.subagentCountsByServer
      ) {
        return;
      }
      shown = next;
      const { mode } = useLiveActivitiesPreference.getState();
      if (mode === "everything" || mode === "server") schedule();
    });
  }, [live, liveState, schedule]);

  useEffect(() => {
    let muteEnd: ReturnType<typeof setTimeout> | null = null;
    const apply = () => {
      if (muteEnd) clearTimeout(muteEnd);
      muteEnd = null;
      const preference = usePushNotificationPreference.getState();
      const synced = useSyncedNotificationLevels.getState().servers;
      let next: ReadonlySet<string> | null = null;
      if (preference.ready) {
        const now = Date.now();
        const settings = serverIds.map(
          (serverId) => [serverId, effectiveServerNotificationSetting(preference, synced[serverId], serverId)] as const,
        );
        next = new Set(
          settings.filter(([, setting]) => !showsInLiveActivity(setting, now)).map(([serverId]) => serverId),
        );
        const ends = settings.flatMap(([, setting]) => {
          const until = mutedUntil(setting, now);
          return until !== null && Number.isFinite(until) ? [until] : [];
        });
        if (ends.length > 0) muteEnd = setTimeout(apply, Math.min(Math.min(...ends) - now, MAX_TIMER_MS));
      }
      const current = hiddenRef.current;
      if (next === current || (next && current && sameServers(next, current))) return;
      hiddenRef.current = next;
      setHidden(next);
      publish();
    };
    apply();
    const unsubscribe = usePushNotificationPreference.subscribe((state, previous) => {
      if (state.ready !== previous.ready || state.servers !== previous.servers) apply();
    });
    const unsubscribeSynced = useSyncedNotificationLevels.subscribe((state, previous) => {
      if (state.servers !== previous.servers) apply();
    });
    return () => {
      unsubscribe();
      unsubscribeSynced();
      if (muteEnd) clearTimeout(muteEnd);
    };
  }, [serverIds, publish]);

  useEffect(() => {
    staleDate.current = foreground ? undefined : new Date(Date.now() + STALE_AFTER_BACKGROUND_MS);
    if (foreground) sync.current?.forget();
    publish(!foreground);
  }, [foreground, publish]);

  useEffect(() => {
    if (!live || !foreground || !enabled) return;
    const interval = setInterval(() => publishRef.current(), OPEN_APP_REFRESH_MS);
    return () => clearInterval(interval);
  }, [live, foreground, enabled]);

  const summaryMode = modeChoice?.mode === "everything" || modeChoice?.mode === "server";
  const pushCandidate = modeChoice?.mode === "server" ? pickedServer(modeChoice.serverId) : activeServerId;
  const pushServerId =
    live &&
    enabled &&
    pushToken &&
    secret &&
    pushCandidate &&
    hidden &&
    !hidden.has(pushCandidate) &&
    supportsPush(pushCandidate) &&
    (!summaryMode || supportsSummaryPush(pushCandidate))
      ? pushCandidate
      : null;
  pushServerRef.current = pushServerId;
  useEffect(() => {
    if (!live || foreground || !pushServerId) return;
    const saved = savedDismissals();
    if (saved.shown && saved.shown.failure.serverId !== pushServerId) updateDismissals({ ...saved, shown: null });
  }, [live, foreground, pushServerId, savedDismissals, updateDismissals]);
  useEffect(() => {
    const covers = pushServerId !== null && !summaryMode;
    useLiveActivityHost.setState({
      serverId: covers ? pushServerId : null,
      startedAt: covers ? activityStartedAt : null,
    });
    return () => useLiveActivityHost.setState({ serverId: null, startedAt: null });
  }, [pushServerId, summaryMode, activityStartedAt]);
  const computerCount = servers.filter((server) => !hidden?.has(server.id)).length;
  // While the app is open, the dev servers of the hosts change without an event of the phone: ask again every 5 s.
  useEffect(() => {
    if (!live || !foreground || !summaryMode) return;
    refreshComputers();
    const interval = setInterval(refreshComputers, COMPUTER_REFRESH_MS);
    return () => clearInterval(interval);
  }, [live, foreground, summaryMode, refreshComputers]);
  const pushServerName = servers.find((server) => server.id === pushServerId)?.name ?? "";
  const pushServerOnline = servers.some((server) => server.id === pushServerId && server.state === "online");
  useEffect(() => {
    if (!live) return;
    const previous = registered.current;
    if (previous && previous.serverId !== pushServerId) {
      registered.current = null;
      void enqueueRegistration(() => post(previous.serverId, LIVE_ACTIVITY_PUSH_ROUTES.remove, {}));
    }
    if (!pushServerOnline && registered.current) registered.current = { ...registered.current, key: "" };
    if (!pushServerId || !pushServerOnline || !pushToken || !secret || !environment) return;
    let cancelled = false;
    const serverAgents = agentsRef.current.filter((agent) => agent.serverId === pushServerId);
    void (async () => {
      let drawn = 0;
      for (const agent of serverAgents) {
        if (agent.avatarUrl) loadPhotoRef.current(pushServerId, agent.id, agent.avatarUrl);
        else drawAwayFace(agent);
        for (const mood of LIVE_ACTIVITY_MOODS) {
          if (avatars.current.has(liveActivityBloubFile(agent.avatarSeed, agent.avatarHue, mood))) continue;
          await drawBloub({ avatarSeed: agent.avatarSeed, avatarHue: agent.avatarHue }, mood);
          drawn += 1;
          if (drawn % BLOUBS_PER_PAUSE === 0) await new Promise((resolve) => setTimeout(resolve, 0));
          if (cancelled) return;
        }
      }
      keepAvatars();
      const registration: LiveActivityPushRegistration = {
        serverId: pushServerId,
        token: pushToken,
        environment,
        secret: encodeLiveActivityBytes(liveActivityHostKeys(secret, pushServerId).secret),
        locale: currentLocale(),
        away: !foreground,
        ...(summaryMode ? { summary: true, serverName: pushServerName, computerCount } : {}),
        photos: serverAgents.flatMap((agent) => {
          const awayFace = awayFaceFile(agent);
          const file = agent.avatarUrl
            ? photos[photoName(pushServerId, agent.id, agent.avatarUrl)]
            : awayFace
              ? photos[awayFace]
              : undefined;
          return file ? [{ agentId: agent.id, file }] : [];
        }),
      };
      const key = JSON.stringify(registration);
      await enqueueRegistration(async () => {
        if (cancelled || disposed.current || registered.current?.key === key) return;
        registered.current = { serverId: pushServerId, key: "" };
        try {
          await post(pushServerId, LIVE_ACTIVITY_PUSH_ROUTES.register, { ...registration });
        } catch {
          return;
        }
        if (!cancelled && registered.current?.serverId === pushServerId) {
          registered.current = { serverId: pushServerId, key };
        }
      });
    })().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [
    live,
    pushServerId,
    pushServerOnline,
    summaryMode,
    pushServerName,
    computerCount,
    pushToken,
    secret,
    environment,
    foreground,
    photos,
    post,
    drawBloub,
    drawAwayFace,
    keepAvatars,
    enqueueRegistration,
  ]);

  useEffect(() => {
    disposed.current = false;
    return () => {
      disposed.current = true;
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      resetLiveActivityActions();
      const previous = registered.current;
      registered.current = null;
      if (previous) {
        void enqueueRegistration(() => postRef.current(previous.serverId, LIVE_ACTIVITY_PUSH_ROUTES.remove, {}));
      }
      void resetLiveActivitySecret().catch(() => undefined);
      if (!live) return;
      live.native.removeAvatars(new Set());
      avatars.current.clear();
      keptAvatars.current = 0;
      setPhotos({});
      void syncFor(live.native).show(null);
      updateDismissals(emptyLiveActivityDismissals());
    };
  }, [live, syncFor, enqueueRegistration, updateDismissals]);

  return applyTeamEvent;
}

function unreadableProps(t: MobileTranslate): AgentLiveActivityProps {
  return {
    mode: "working",
    label: t("mobile.liveActivity.stale.label"),
    symbol: "sparkles",
    tint: "#8E8E93",
    title: t("mobile.liveActivity.appName"),
    detail: t("mobile.liveActivity.stale.detail"),
    compact: "",
    compactTint: "#8E8E93",
    footer: "",
    detailLines: 2,
    detailMarkdown: false,
    rows: [],
    avatar: "",
    tapUrl: LIVE_ACTIVITY_LIST_URL,
    buttons: [],
    agents: [],
    agentCount: 0,
    listUrl: LIVE_ACTIVITY_LIST_URL,
    moreLabel: "",
    appName: t("mobile.liveActivity.appName"),
    staleLabel: t("mobile.liveActivity.stale.label"),
    staleDetail: t("mobile.liveActivity.stale.detail"),
  };
}

const ACTION_FAILURES: Record<LiveActivityAction["type"], readonly [MobileTextKey, MobileTextKey]> = {
  "open-agent": ["mobile.liveActivity.error.openChat", "mobile.liveActivity.error.openChatFallback"],
  "open-failure": ["mobile.liveActivity.error.clearFailure", "mobile.liveActivity.error.clearFailureFallback"],
  "answer-prompt": ["mobile.liveActivity.error.answer", "mobile.liveActivity.error.answerFallback"],
  "respond-approval": ["mobile.liveActivity.error.decision", "mobile.liveActivity.error.decisionFallback"],
};

function performAction(
  action: LiveActivityAction,
  post: (serverId: string, path: string, body: TeamProtocolV2Json) => Promise<void>,
): Promise<void> {
  switch (action.type) {
    case "open-agent":
      return Promise.resolve();
    case "open-failure":
      return post(action.serverId, TEAM_API_ROUTES.agent.failuresAcknowledge(action.agentId), {
        turnId: action.turnId,
      });
    case "answer-prompt":
      return post(action.serverId, TEAM_API_ROUTES.respond.prompt, {
        requestId: action.requestId,
        answers: action.answers,
      });
    case "respond-approval":
      return post(action.serverId, TEAM_API_ROUTES.respond.approval, {
        requestId: action.requestId,
        decision: action.decision,
      });
  }
}

function awayFaceFile(agent: BloubAgent): string | null {
  return agent.avatarColor
    ? liveActivityBloubFile(agent.avatarSeed, agent.avatarHue, AWAY_COLOR_MOOD, agent.avatarColor)
    : null;
}

function photoName(serverId: string, agentId: string, avatarUrl: string): string {
  return liveActivityFileName([serverId, agentId, avatarVersion(avatarUrl)]);
}

function avatarVersion(avatarUrl: string): string {
  try {
    return new URL(avatarUrl).searchParams.get("v") ?? "";
  } catch {
    return "";
  }
}

function sameServers(left: ReadonlySet<string>, right: ReadonlySet<string>): boolean {
  return left.size === right.size && [...left].every((serverId) => right.has(serverId));
}

function isAgentEvent(event: AgentEvent | TeamRealtimeEvent): event is AgentEvent {
  return (
    event.type !== "team-identity" &&
    event.type !== "team-presence" &&
    event.type !== "team-direct-message" &&
    event.type !== "team-direct-typing"
  );
}
