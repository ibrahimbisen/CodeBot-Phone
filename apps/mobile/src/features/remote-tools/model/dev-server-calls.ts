import {
  type DevServer,
  isDevServer,
  isDevServerList,
  isDevServerLogs,
  isProjectScripts,
  isRemoteDevServerPage,
  type OpenRemoteDevServerInput,
  type ProjectScripts,
  type StartDevServerInput,
} from "@codebot/contracts/ipc";
import { isDynamicRecord } from "@codebot/contracts/runtime-values";
import { REMOTE_DEV_SERVERS_ROUTES } from "@codebot/contracts/team-protocol/remote-dev-servers-v1";
import { callHost, decoded, HostCallError, type HostConnection } from "./host-calls";

function decodeList(value: unknown): DevServer[] {
  if (isDynamicRecord(value) && isDevServerList(value.servers)) return value.servers;
  throw new HostCallError(500, "");
}

export function devServerCalls(connection: HostConnection | null) {
  const server = decoded(isDevServer);
  return {
    list: () => callHost(connection, REMOTE_DEV_SERVERS_ROUTES.list, decodeList),
    start: (input: StartDevServerInput) => callHost(connection, REMOTE_DEV_SERVERS_ROUTES.start, server, { ...input }),
    stop: (id: string) => callHost(connection, REMOTE_DEV_SERVERS_ROUTES.stop, server, { id }),
    restart: (id: string) => callHost(connection, REMOTE_DEV_SERVERS_ROUTES.restart, server, { id }),
    remove: (id: string) => callHost(connection, REMOTE_DEV_SERVERS_ROUTES.remove, () => undefined, { id }),
    logs: async (id: string) =>
      (await callHost(connection, REMOTE_DEV_SERVERS_ROUTES.logs, decoded(isDevServerLogs), { id })).text,
    setPath: (id: string, path: string) =>
      callHost(connection, REMOTE_DEV_SERVERS_ROUTES.setPath, server, { id, path }),
    open: async (input: OpenRemoteDevServerInput) =>
      (await callHost(connection, REMOTE_DEV_SERVERS_ROUTES.open, decoded(isRemoteDevServerPage), { ...input })).tabId,
    scripts: (folder: string) =>
      callHost(connection, REMOTE_DEV_SERVERS_ROUTES.scripts, decoded(isProjectScripts), { folder }),
    saveScripts: (folder: string, { scripts, setupScriptId, runSetupOnNewChat }: ProjectScripts) =>
      callHost(connection, REMOTE_DEV_SERVERS_ROUTES.saveScripts, decoded(isProjectScripts), {
        folder,
        scripts: { scripts: scripts.map((script) => ({ ...script })), setupScriptId, runSetupOnNewChat },
      }),
  };
}

export type DevServerCalls = ReturnType<typeof devServerCalls>;
