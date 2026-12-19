import { type RemoteTeamDirectoryClient, runTeamEffect } from "@codebot/team-client";
import { isDynamicRecord, isNumber } from "@codebot/contracts/runtime-values";
import { useEffect, useRef, useState } from "react";
import { supportLog, supportLogValue } from "@/features/support/model/support-log";
import type { PushEnvironment } from "@/shared/lib/push-environment";

const RETRY_MS = 30_000;

export function useInvitationPush(
  directory: RemoteTeamDirectoryClient,
  foreground: boolean,
  device: { token: string; environment: PushEnvironment } | null | undefined,
): void {
  const [attempt, setAttempt] = useState(0);
  const saved = useRef<{ directory: RemoteTeamDirectoryClient; key: string } | null>(null);
  const token = device?.token;
  const environment = device?.environment;
  const known = device !== undefined;
  useEffect(() => {
    if (!known || !foreground) return;
    const key = `${environment ?? ""}:${token ?? ""}`;
    if (saved.current?.directory === directory && saved.current.key === key) return;
    let current = true;
    let again: ReturnType<typeof setTimeout> | undefined;
    runTeamEffect(directory.setPushDevice(token && environment ? { token, environment } : null)).then(
      () => {
        if (!current) return;
        saved.current = { directory, key };
        supportLog.add("info", "app", `Notifications: invitations ${token ? "on" : "off"}`);
      },
      (error: unknown) => {
        if (!current) return;
        supportLog.add("warn", "app", `Notifications: invitations not registered: ${supportLogValue(error)}`);
        const status = isDynamicRecord(error) && isNumber(error.status) ? error.status : 0;
        if (status >= 400 && status < 500 && status !== 429) saved.current = { directory, key };
        else again = setTimeout(() => setAttempt((count) => count + 1), RETRY_MS);
      },
    );
    return () => {
      current = false;
      clearTimeout(again);
    };
  }, [directory, foreground, known, token, environment, attempt]);
}
