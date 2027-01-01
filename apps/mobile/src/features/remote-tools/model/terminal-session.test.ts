import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { HostCallError, hostCallFailure } from "./host-calls";
import { TerminalSession, type TerminalSessionOptions, type TerminalView } from "./terminal-session";
import { terminalCalls } from "./terminal-stream";
import { settle, TestHost } from "./test-host";

const SIZE = { cols: 80, rows: 24 };

class Screen implements TerminalView {
  text = "";
  replays = 0;
  readonly kept: boolean[] = [];
  session: TerminalSession | null = null;
  replay(text: string) {
    this.text = text;
    this.replays += 1;
  }
  write(data: string, kept: boolean) {
    this.text += data;
    this.kept.push(kept);
    this.session?.shown(data.length);
  }
}

let host: TestHost;
let screen: Screen;

function session(options: Partial<TerminalSessionOptions> = {}): TerminalSession {
  const made = new TerminalSession({
    key: "k",
    serverId: "s1",
    cwd: "/work",
    terminal: null,
    calls: terminalCalls(() => host),
    online: true,
    foreground: true,
    createKey: () => "key",
    gapText: () => "gap",
    ...options,
  });
  screen.session = made;
  made.show(screen);
  return made;
}

beforeEach(() => {
  host = new TestHost();
  screen = new Screen();
});
afterEach(() => {
  host.end(0);
  vi.restoreAllMocks();
});

test("opens in the folder and shows the output", async () => {
  const terminal = session();
  await terminal.start(SIZE);
  host.print("hello");
  await settle();
  expect(host.calls[0]?.body).toMatchObject({ cwd: "/work", cols: 80, rows: 24, key: "key" });
  expect(screen.text).toBe("hello");
  expect(terminal.state().link).toBe("connected");
});

test("shows output from a break one time and types nothing two times", async () => {
  const terminal = session();
  await terminal.start(SIZE);
  host.print("one ");
  await settle();
  host.losesAnswer = (path) => path.endsWith("/input");
  expect(terminal.write("ls\r")).toBe(true);
  await settle();
  host.cut();
  await settle();
  expect(terminal.state().link).toBe("reconnecting");
  host.losesAnswer = null;
  host.print("two ");
  host.online = true;
  terminal.setOnline(false);
  terminal.setOnline(true);
  await settle();
  host.print("three");
  await settle();
  expect(screen.text).toBe("one two three");
  expect(host.written).toEqual(["ls\r"]);
  expect(terminal.state().link).toBe("connected");
});

test("takes no new input while the connection is away", async () => {
  const terminal = session();
  await terminal.start(SIZE);
  await settle();
  terminal.setOnline(false);
  expect(terminal.state().link).toBe("reconnecting");
  expect(terminal.write("rm x\r")).toBe(false);
  terminal.setOnline(true);
  await settle();
  expect(host.written).toEqual([]);
  expect(terminal.write("ls\r")).toBe(true);
  await settle();
  expect(host.written).toEqual(["ls\r"]);
});

test("a quiet terminal is connected again directly after a break", async () => {
  const terminal = session();
  await terminal.start(SIZE);
  host.print("$ ");
  await settle();
  host.cut();
  await settle();
  expect(terminal.state().link).toBe("reconnecting");
  host.online = true;
  terminal.setOnline(false);
  terminal.setOnline(true);
  await settle();
  expect(terminal.state().link).toBe("connected");
  expect(host.calls.filter((call) => call.path.endsWith("/output")).at(-1)?.body).toMatchObject({ waitMs: 10_000 });
  expect(screen.text).toBe("$ ");
});

test("asks for no output in the background and shows the missed output later", async () => {
  const terminal = session();
  await terminal.start(SIZE);
  host.print("a");
  await settle();
  terminal.setForeground(false);
  host.print("b");
  await settle();
  const asked = host.paths("/output");
  host.print("c");
  await settle();
  expect(host.paths("/output")).toBe(asked);
  terminal.setForeground(true);
  await settle();
  expect(screen.text).toBe("abc");
});

test("a screen that opens again gets the output one time", async () => {
  const terminal = session();
  await terminal.start(SIZE);
  host.print("a");
  await settle();
  terminal.hide(screen);
  host.print("b");
  await settle();
  const second = new Screen();
  second.session = terminal;
  terminal.show(second);
  await terminal.start(SIZE);
  host.print("c");
  await settle();
  expect(second.text).toBe("abc");
  expect(host.paths("/open")).toBe(1);
});

test("a terminal from before shows its kept output without answers to old questions", async () => {
  host.print("old");
  const terminal = session({ terminal: { id: "t1", shell: "zsh", cwd: "/work", startedAt: 1, running: true } });
  await terminal.start(SIZE);
  await settle();
  host.print("new");
  await settle();
  expect(screen.text).toBe("oldnew");
  expect(screen.kept).toEqual([true, false]);
  expect(host.paths("/open")).toBe(0);
});

test("says that the terminal has ended and takes no more input", async () => {
  const terminal = session();
  await terminal.start(SIZE);
  host.print("bye");
  host.end(3);
  await settle();
  expect(terminal.state()).toMatchObject({ link: "ended", end: { reason: "exited", code: 3 } });
  expect(terminal.write("x")).toBe(false);
  expect(screen.text).toBe("bye");
});

test.each([
  [401, "forbidden"],
  [403, "forbidden"],
  [400, "closed"],
  [404, "closed"],
])("ends when the host answers %i", async (status, reason) => {
  const terminal = session();
  await terminal.start(SIZE);
  await settle();
  host.refuse = () => ({ status, body: { error: "no" } });
  host.wake();
  await settle();
  expect(terminal.state().end).toEqual({ reason, code: null });
});

test("shows the text of the host for a folder that does not exist", async () => {
  host.refuse = (path) => (path.endsWith("/open") ? { status: 400, body: { error: "This folder is gone." } } : null);
  const terminal = session();
  await terminal.start(SIZE);
  const { failure } = terminal.state();
  expect(failure).toEqual(new HostCallError(400, "This folder is gone."));
  expect(hostCallFailure(failure)).toBe("refused");
  expect(host.paths("/open")).toBe(1);
});

test("asks one time when too many terminals are open", async () => {
  host.refuse = (path) => (path.endsWith("/open") ? { status: 409, body: { error: "Too many." } } : null);
  const terminal = session();
  await terminal.start(SIZE);
  expect(host.paths("/open")).toBe(1);
  expect(terminal.state().failure).toEqual(new HostCallError(409, "Too many."));
});

test("closes on the server", async () => {
  const terminal = session();
  await terminal.start(SIZE);
  await settle();
  await terminal.close();
  expect(host.calls.at(-1)).toMatchObject({ path: expect.stringContaining("/close"), body: { id: "t1" } });
});

test("sends the size of the screen when it changes", async () => {
  const terminal = session();
  await terminal.start(SIZE);
  await settle();
  terminal.resize({ cols: 80, rows: 24 });
  terminal.resize({ cols: 140, rows: 12 });
  await settle();
  expect(host.calls.filter((call) => call.path.endsWith("/resize")).map((call) => call.body)).toEqual([
    { id: "t1", cols: 140, rows: 12 },
  ]);
});

test("a terminal that no screen shows does not lose its connection", async () => {
  vi.useFakeTimers();
  try {
    const terminal = session();
    await terminal.start(SIZE);
    await vi.advanceTimersByTimeAsync(0);
    terminal.hide(screen);
    host.print("$ ");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(terminal.state().link).toBe("connected");
    terminal.show(screen);
    await vi.advanceTimersByTimeAsync(0);
    expect(terminal.state().link).toBe("connected");
    expect(terminal.write("ls\r")).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

test("says that text is too long, and takes input after it", async () => {
  const terminal = session();
  await terminal.start(SIZE);
  await settle();
  expect(terminal.write("x".repeat(1024 * 1024 + 1))).toBe(false);
  expect(terminal.inputTooLong).toBe(true);
  expect(terminal.write("ls\r")).toBe(true);
  expect(terminal.inputTooLong).toBe(false);
});
