import { DEV_SERVER_LIMITS, type DevServer, folderInside, type ProjectScripts } from "@codebot/contracts/ipc";
import type { MobileTextKey } from "@codebot/i18n/mobile";

const STATUS_ORDER = { running: 0, starting: 1, failed: 2, exited: 3, stopped: 4 } as const satisfies Record<
  DevServer["status"],
  number
>;

export function devServerStatusKey(status: DevServer["status"]): MobileTextKey {
  return `mobile.remoteTools.devServers.status.${status}`;
}

export function isDevServerActive(server: Pick<DevServer, "status">): boolean {
  return server.status === "running" || server.status === "starting";
}

/** The dev servers of a folder or of an agent. Without both, all of them. A running one comes first. */
export function devServersFor(
  servers: readonly DevServer[],
  { folder, agentId }: { folder?: string | undefined; agentId?: string | undefined },
): DevServer[] {
  return servers
    .filter(
      (server) =>
        (!folder && !agentId) ||
        (agentId ? server.agentId === agentId : false) ||
        (folder ? folderInside(folder, server.cwd) : false),
    )
    .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || b.startedAt - a.startedAt);
}

function scriptId(name: string, taken: ReadonlySet<string>): string {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/gu, "-")
      .replace(/^-+|-+$/gu, "")
      .slice(0, DEV_SERVER_LIMITS.scriptId - 4) || "script";
  let id = base;
  for (let number = 2; taken.has(id); number += 1) id = `${base}-${number}`;
  return id;
}

/** The saved commands with one more. Null when the command is there already or the folder has no place for it. */
export function withDevServerScript(saved: ProjectScripts, name: string, command: string): ProjectScripts | null {
  if (saved.scripts.length >= DEV_SERVER_LIMITS.scripts) return null;
  if (saved.scripts.some((script) => script.runAs === "server" && script.command === command)) return null;
  const shown = (name || command).slice(0, DEV_SERVER_LIMITS.scriptName);
  const id = scriptId(shown, new Set(saved.scripts.map((script) => script.id)));
  return { ...saved, scripts: [...saved.scripts, { id, name: shown, command, runAs: "server" }] };
}

// biome-ignore lint/suspicious/noControlCharactersInRegex: these are the control characters that the output has
const CONTROLS = /\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)|\u001b\[[0-?]*[ -/]*[@-~]|\u001b[@-Z\\-_]/gu;

/** The output without colors and cursor moves. A line that was written again shows its last text. */
export function plainOutput(text: string): string {
  return text
    .replace(CONTROLS, "")
    .replaceAll("\r\n", "\n")
    .split("\n")
    .map((line) => line.replace(/\r+$/u, "").split("\r").at(-1) ?? "")
    .join("\n")
    .trimEnd();
}
