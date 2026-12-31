import { beforeEach, expect, test } from "vitest";
import { hostCallFailure } from "./host-calls";
import { TerminalSessions } from "./terminal-sessions";
import { settle, TestHost } from "./test-host";

const SIZE = { cols: 80, rows: 24 };
let host: TestHost;
let sessions: TerminalSessions;

function phone(): TerminalSessions {
  const made = new TerminalSessions();
  let key = 0;
  made.connect({
    connection: () => host,
    createKey: () => {
      key += 1;
      return `key-${key}`;
    },
    gapText: () => "",
  });
  made.setOnline(new Set(["s1"]));
  return made;
}

beforeEach(() => {
  host = new TestHost();
  sessions = phone();
});

test("comes back to the open terminal of the folder", async () => {
  const first = await sessions.visit("s1", "/work");
  await first.start(SIZE);
  sessions.leave(first);
  expect(await sessions.visit("s1", "/work")).toBe(first);
  expect(await sessions.visit("s1", "/other")).not.toBe(first);
  sessions.clear();
});

test("finds the terminal on the server after the app was closed", async () => {
  const before = await sessions.visit("s1", "/work");
  await before.start(SIZE);
  sessions.clear();
  const after = phone();
  const found = await after.visit("s1", "/work");
  expect(found.state().terminal?.id).toBe("t1");
  await found.start(SIZE);
  expect(host.paths("/open")).toBe(1);
  after.clear();
});

test("makes a new terminal next to the open one", async () => {
  const first = await sessions.visit("s1", null);
  await first.start(SIZE);
  const second = await sessions.visit("s1", null, true);
  await second.start(SIZE);
  expect(host.paths("/open")).toBe(2);
  expect(sessions.all()).toEqual([first, second]);
  expect(await sessions.visit("s1", null)).toBe(second);
  sessions.clear();
});

test("forgets a terminal that has ended when its screen closes", async () => {
  const first = await sessions.visit("s1", "/work");
  first.show({ replay: () => undefined, write: () => undefined });
  await first.start(SIZE);
  host.end(0);
  await settle();
  sessions.leave(first);
  expect(sessions.all()).toEqual([]);
});

test("a person without the right gets no terminal", async () => {
  host.refuse = () => ({ status: 403, body: { error: "no" } });
  const failure = await sessions.visit("s1", null).catch((error: unknown) => error);
  expect(hostCallFailure(failure)).toBe("forbidden");
  expect(sessions.all()).toEqual([]);
});
