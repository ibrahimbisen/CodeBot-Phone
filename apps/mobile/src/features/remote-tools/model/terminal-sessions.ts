import type { RemoteTerminal } from "@codebot/contracts/ipc";
import type { HostConnection } from "./host-calls";
import { TerminalSession } from "./terminal-session";
import { terminalCalls } from "./terminal-stream";

export interface TerminalSessionsOptions {
  connection: (serverId: string) => HostConnection | null;
  createKey: () => string;
  gapText: () => string;
}

/** The terminals that this phone has open, for all servers. They stay in memory until the app or the account closes. */
export class TerminalSessions {
  #options: TerminalSessionsOptions | null = null;
  #sessions: readonly TerminalSession[] = [];
  #online: ReadonlySet<string> = new Set();
  #foreground = true;
  readonly #listeners = new Set<() => void>();

  connect(options: TerminalSessionsOptions): void {
    this.#options = options;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  all = (): readonly TerminalSession[] => this.#sessions;

  setForeground(foreground: boolean): void {
    this.#foreground = foreground;
    for (const session of this.#sessions) session.setForeground(foreground);
  }

  setOnline(serverIds: ReadonlySet<string>): void {
    this.#online = serverIds;
    for (const session of this.#sessions) session.setOnline(serverIds.has(session.serverId));
  }

  /**
   * The terminal for a folder: one that is still open on the server, or a new one. Without a folder it is the terminal
   * that was used last. `fresh` always makes a new one.
   */
  async visit(serverId: string, cwd: string | null, fresh = false): Promise<TerminalSession> {
    if (fresh) return this.#add(serverId, cwd, null);
    const known = this.#find(serverId, cwd);
    if (known) return this.use(known);
    const { terminals } = await this.#calls(serverId).list();
    const ids = new Set(this.#sessions.map((session) => session.state().terminal?.id));
    for (const terminal of terminals.toSorted((a, b) => a.startedAt - b.startedAt))
      if (terminal.running && !ids.has(terminal.id)) this.#add(serverId, terminal.cwd, terminal);
    const left = this.#find(serverId, cwd);
    return left ? this.use(left) : this.#add(serverId, cwd, null);
  }

  /** Puts a terminal at the end of the list: the last one is the one that was used last. */
  use(session: TerminalSession): TerminalSession {
    if (this.#sessions.at(-1) !== session) this.#set([...this.#sessions.filter((other) => other !== session), session]);
    return session;
  }

  /** The screen of the terminal closed. A terminal that ended or never opened has nothing to come back to. */
  leave(session: TerminalSession): void {
    if (session.state().end || session.empty) this.#remove(session);
  }

  async close(session: TerminalSession): Promise<void> {
    this.#remove(session);
    await session.close();
  }

  clear(): void {
    for (const session of this.#sessions) session.drop();
    this.#set([]);
    this.#options = null;
  }

  #find(serverId: string, cwd: string | null): TerminalSession | undefined {
    return this.#sessions.findLast(
      (session) =>
        session.serverId === serverId &&
        !session.empty &&
        session.state().end === null &&
        (cwd === null || session.cwd === cwd || session.state().terminal?.cwd === cwd),
    );
  }

  #calls(serverId: string) {
    return terminalCalls(() => this.#options?.connection(serverId) ?? null);
  }

  #add(serverId: string, cwd: string | null, terminal: RemoteTerminal | null): TerminalSession {
    const session = new TerminalSession({
      key: this.#options?.createKey() ?? "",
      serverId,
      cwd,
      terminal,
      calls: this.#calls(serverId),
      online: this.#online.has(serverId),
      foreground: this.#foreground,
      createKey: () => this.#options?.createKey() ?? "",
      gapText: () => this.#options?.gapText() ?? "",
    });
    this.#set([...this.#sessions, session]);
    return session;
  }

  #remove(session: TerminalSession): void {
    this.#set(this.#sessions.filter((other) => other !== session));
  }

  #set(sessions: readonly TerminalSession[]): void {
    this.#sessions = sessions;
    for (const listener of [...this.#listeners]) listener();
  }
}

export const terminalSessions = new TerminalSessions();
