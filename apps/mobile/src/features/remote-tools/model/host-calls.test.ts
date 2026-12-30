import { mobileTranslateFor } from "@codebot/i18n/mobile";
import { expect, test } from "vitest";
import { devServerCalls } from "./dev-server-calls";
import { callHost, HostCallError, hostCallFailure } from "./host-calls";
import { remoteToolAccess } from "./remote-tools-access";
import { hostFailureText, terminalStatus } from "./terminal-status";

const t = mobileTranslateFor("en");
const answers = (status: number, body: unknown) => ({ fetchRaw: async () => ({ status, body }) });
const failed = (work: Promise<unknown>) => work.then(() => null).catch((error: unknown) => error);

test("tells no right, no connection and a refusal apart", async () => {
  const read = (status: number) => failed(callHost(answers(status, { error: "text" }), "/x", () => true));
  expect(hostCallFailure(await read(401))).toBe("forbidden");
  expect(hostCallFailure(await read(403))).toBe("forbidden");
  expect(hostCallFailure(await read(400))).toBe("refused");
  expect(hostCallFailure(await read(503))).toBe("failed");
  expect(hostCallFailure(await failed(callHost(null, "/x", () => true)))).toBe("offline");
});

test("an old host shows nothing, and only the host knows if an admin may use it", () => {
  expect(remoteToolAccess({ supported: false, role: "owner", probe: "allowed" })).toBe("unsupported");
  expect(remoteToolAccess({ supported: true, role: "owner", probe: "unknown" })).toBe("allowed");
  expect(remoteToolAccess({ supported: true, role: "admin", probe: "unknown" })).toBe("unknown");
  expect(remoteToolAccess({ supported: true, role: "admin", probe: "forbidden" })).toBe("forbidden");
  expect(remoteToolAccess({ supported: true, role: "member", probe: "allowed" })).toBe("forbidden");
});

test("has a text for each state of a terminal", () => {
  const base = { access: "allowed", connected: true, problem: null, state: null } as const;
  const state = { link: "connected", failure: null, end: null, terminal: null } as const;
  const text = (input: Parameters<typeof terminalStatus>[0]) => terminalStatus(input, t)?.text;
  expect(text({ ...base, access: "unsupported" })).toBe(t("mobile.remoteTools.terminal.unsupported"));
  expect(text({ ...base, access: "forbidden" })).toBe(t("mobile.remoteTools.forbidden"));
  expect(text({ ...base, connected: false })).toBe(t("mobile.remoteTools.terminal.offline"));
  expect(text({ ...base, state })).toBeUndefined();
  expect(terminalStatus({ ...base, state: { ...state, link: "reconnecting" } }, t)).toMatchObject({
    place: "line",
    text: t("mobile.remoteTools.terminal.reconnecting"),
  });
  const refused = new HostCallError(400, "This folder does not exist.");
  expect(text({ ...base, state: { ...state, link: "connecting", failure: refused } })).toBe(
    "This folder does not exist.",
  );
  expect(
    terminalStatus({ ...base, state: { ...state, link: "ended", end: { reason: "exited", code: 2 } } }, t),
  ).toEqual({ place: "line", text: t("mobile.remoteTools.terminal.exitedWithCode", { code: 2 }), action: "new" });
});

test("reads the dev servers and says why a page did not open", async () => {
  const server = {
    id: "d1",
    name: "web",
    command: "npm run dev",
    cwd: "/work",
    status: "running",
    pid: 1,
    ports: [3000],
    startedAt: 1,
    exitCode: null,
    agentId: null,
    scriptId: null,
    path: null,
  };
  expect(await devServerCalls(answers(200, { servers: [server] })).list()).toEqual([server]);
  expect(await devServerCalls(answers(200, { tabId: "tab" })).open({ id: "d1", port: 3000 })).toBe("tab");
  const refusal = await failed(devServerCalls(answers(400, { error: "No browser." })).open({ id: "d1", port: 1 }));
  expect(hostFailureText(refusal, t, { offline: "offline", failed: "failed" })).toBe("No browser.");
});
