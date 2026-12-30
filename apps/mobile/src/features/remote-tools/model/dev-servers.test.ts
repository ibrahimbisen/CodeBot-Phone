import type { DevServer } from "@codebot/contracts/ipc";
import { expect, test } from "vitest";
import { devServersFor, plainOutput, withDevServerScript } from "./dev-servers";
import { folderName } from "./folder-name";

const server = (id: string, change: Partial<DevServer>): DevServer => ({
  id,
  name: id,
  command: "run",
  cwd: "/work",
  status: "running",
  pid: null,
  ports: [],
  startedAt: 1,
  exitCode: null,
  agentId: null,
  scriptId: null,
  ...change,
});

test("shows the dev servers of a folder or an agent, running ones first", () => {
  const servers = [
    server("stopped", { status: "stopped" }),
    server("inside", { cwd: "/work/app" }),
    server("near", { cwd: "/workshop" }),
    server("agent", { cwd: "/else", agentId: "a1", startedAt: 5 }),
  ];
  const ids = (input: Parameters<typeof devServersFor>[1]) => devServersFor(servers, input).map((item) => item.id);
  expect(ids({ folder: "/work" })).toEqual(["inside", "stopped"]);
  expect(ids({ folder: "/work", agentId: "a1" })).toEqual(["agent", "inside", "stopped"]);
  expect(ids({})).toHaveLength(4);
});

test("saves a command next to the other ones and only one time", () => {
  const saved = {
    scripts: [{ id: "dev", name: "Dev", command: "npm run dev", runAs: "server" as const }],
    setupScriptId: "dev",
    runSetupOnNewChat: true,
  };
  expect(withDevServerScript(saved, "Dev", "npm run dev")).toBeNull();
  const next = withDevServerScript(saved, "Dev", "npm run dev2");
  expect(next).toMatchObject({ setupScriptId: "dev", runSetupOnNewChat: true });
  expect(next?.scripts.map((script) => script.id)).toEqual(["dev", "dev-2"]);
});

test("shows plain output", () => {
  expect(plainOutput("\u001b[32mready\u001b[0m\r\n10%\r90%\r100%\r\n\u001b]0;title\u0007end\n")).toBe(
    "ready\n100%\nend",
  );
});

test("names a folder of each system", () => {
  expect(folderName("/Users/me/site/")).toBe("site");
  expect(folderName("C:\\work\\site")).toBe("site");
  expect(folderName(null)).toBe("");
});
