import type { RemoteRecoveryStatus } from "@codebot/team-client";

export const QUIET_BREAK_MS = 5_000;
export const RECONNECTING_MS = 60_000;

const REPAIR_STATUS: RemoteRecoveryStatus = { phase: "connecting", attempt: 1, remainingSeconds: 0 };

export function createLinkStatus(output: { show(status: RemoteRecoveryStatus): void; hold(holding: boolean): void }) {
  let recovery: RemoteRecoveryStatus | null = null;
  let shown: RemoteRecoveryStatus | null = null;
  let repairStartedAt: number | null = null;
  let repairVisible = false;
  let holding = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const publish = () => {
    if (!recovery) return;
    const next = recovery.phase === "online" && repairVisible ? REPAIR_STATUS : recovery;
    if (next === shown) return;
    shown = next;
    output.show(next);
  };
  const hold = (value: boolean) => {
    if (holding === value) return;
    holding = value;
    output.hold(value);
  };
  const startQuietTime = () => {
    clearTimeout(timer);
    repairStartedAt = Date.now();
    hold(true);
    timer = setTimeout(() => {
      repairVisible = true;
      publish();
      hold(false);
    }, QUIET_BREAK_MS);
  };
  return {
    quietTimeLeft: () =>
      repairStartedAt === null ? QUIET_BREAK_MS : Math.max(0, repairStartedAt + QUIET_BREAK_MS - Date.now()),
    recovery(status: RemoteRecoveryStatus) {
      recovery = status;
      publish();
    },
    repairing(value: boolean) {
      if (value === (repairStartedAt !== null)) return;
      if (value) return startQuietTime();
      clearTimeout(timer);
      repairStartedAt = null;
      repairVisible = false;
      publish();
      hold(false);
    },
    setActive(active: boolean) {
      if (repairStartedAt === null || repairVisible) return;
      if (active) startQuietTime();
      else clearTimeout(timer);
    },
    dispose() {
      clearTimeout(timer);
      hold(false);
    },
  };
}

export function createOutageClock(expired: () => void) {
  let down = false;
  let over = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    clearTimeout(timer);
    timer = undefined;
  };
  const start = () => {
    stop();
    over = false;
    timer = setTimeout(() => {
      over = true;
      expired();
    }, RECONNECTING_MS);
  };
  return {
    reconnecting: () => down && !over,
    update(isDown: boolean) {
      if (isDown === down) return;
      down = isDown;
      if (down) start();
      else stop();
    },
    setActive(active: boolean) {
      if (!active) stop();
      else if (down) start();
    },
    dispose: stop,
  };
}
