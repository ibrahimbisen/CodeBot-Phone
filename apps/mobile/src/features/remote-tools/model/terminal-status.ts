import type { MobileTranslate } from "@codebot/i18n/mobile";
import { type HostCallFailure, hostCallFailure } from "./host-calls";
import type { RemoteToolAccess } from "./remote-tools-access";
import type { TerminalSessionState } from "./terminal-session";

export interface TerminalStatus {
  /** `cover` hides an empty terminal. `line` leaves the output readable. */
  place: "cover" | "line";
  text: string;
  action: "retry" | "new" | null;
}

/** The text of the host is the best one when it refuses a request: for example, a folder that does not exist. */
export function hostFailureText(
  error: unknown,
  t: MobileTranslate,
  texts: Record<Exclude<HostCallFailure, "forbidden" | "refused">, string>,
): string {
  const failure = hostCallFailure(error);
  if (failure === "forbidden") return t("mobile.remoteTools.forbidden");
  if (failure === "offline") return texts.offline;
  return (error instanceof Error && error.message) || texts.failed;
}

export function terminalStatus(
  {
    access,
    connected,
    problem,
    state,
  }: { access: RemoteToolAccess; connected: boolean; problem: unknown; state: TerminalSessionState | null },
  t: MobileTranslate,
): TerminalStatus | null {
  const cover = (text: string, action: TerminalStatus["action"] = null) => ({ place: "cover", text, action }) as const;
  const failed = (error: unknown) =>
    cover(
      hostFailureText(error, t, {
        offline: t("mobile.remoteTools.terminal.offline"),
        failed: t("mobile.remoteTools.terminal.failed"),
      }),
      hostCallFailure(error) === "forbidden" ? null : "retry",
    );
  if (state?.end) {
    const { reason, code } = state.end;
    const text =
      reason === "forbidden"
        ? t("mobile.remoteTools.forbidden")
        : reason === "closed"
          ? t("mobile.remoteTools.terminal.closed")
          : code
            ? t("mobile.remoteTools.terminal.exitedWithCode", { code })
            : t("mobile.remoteTools.terminal.exited");
    return { place: "line", text, action: reason === "forbidden" ? null : "new" };
  }
  if (state?.link === "connected") return null;
  if (state?.link === "reconnecting")
    return { place: "line", text: t("mobile.remoteTools.terminal.reconnecting"), action: null };
  if (state?.failure) return failed(state.failure);
  if (problem) return failed(problem);
  if (state) return cover(t("mobile.remoteTools.terminal.opening"));
  if (access === "forbidden") return cover(t("mobile.remoteTools.forbidden"));
  if (!connected) return cover(t("mobile.remoteTools.terminal.offline"));
  if (access === "unsupported") return cover(t("mobile.remoteTools.terminal.unsupported"));
  return cover(t("mobile.remoteTools.terminal.opening"));
}
