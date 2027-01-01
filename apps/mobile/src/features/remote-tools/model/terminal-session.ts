import type { RemoteTerminal } from "@codebot/contracts/ipc";
import { TerminalGate } from "./terminal-gate";
import {
  attachTerminalStream,
  openTerminalStream,
  type RemoteTerminalCalls,
  type RemoteTerminalEnd,
  type TerminalSize,
  type TerminalStream,
  type TerminalStreamEvents,
} from "./terminal-stream";
import { TerminalTranscript } from "./terminal-transcript";

export type TerminalLink = "connecting" | "connected" | "reconnecting" | "ended";

export interface TerminalSessionState {
  link: TerminalLink;
  /** Why the terminal could not open. A new `start` tries again. */
  failure: unknown;
  end: RemoteTerminalEnd | null;
  terminal: RemoteTerminal | null;
}

/** The screen part of a terminal. `kept` output is old: the view must not answer the questions in it. */
export interface TerminalView {
  replay(text: string): void;
  write(data: string, kept: boolean): void;
}

export interface TerminalSessionOptions {
  key: string;
  serverId: string;
  cwd: string | null;
  terminal: RemoteTerminal | null;
  calls: RemoteTerminalCalls;
  online: boolean;
  foreground: boolean;
  createKey: () => string;
  gapText: () => string;
}

const DIM = "\u001b[2m";
const RESET = "\u001b[0m";

/** One terminal of a server. It continues when its screen closes, so that the user can come back to it. */
export class TerminalSession {
  readonly key: string;
  readonly serverId: string;
  readonly cwd: string | null;
  readonly #options: TerminalSessionOptions;
  readonly #gate: TerminalGate;
  readonly #transcript = new TerminalTranscript();
  readonly #listeners = new Set<() => void>();
  #state: TerminalSessionState;
  #stream: TerminalStream | null = null;
  #starting = false;
  #dropped = false;
  #lost = false;
  #tooLong = false;
  #online: boolean;
  #foreground: boolean;
  #view: TerminalView | null = null;
  #unshown = 0;
  #size: TerminalSize | null = null;

  constructor(options: TerminalSessionOptions) {
    this.#options = options;
    this.key = options.key;
    this.serverId = options.serverId;
    this.cwd = options.terminal?.cwd ?? options.cwd;
    this.#online = options.online;
    this.#foreground = options.foreground;
    this.#gate = new TerminalGate(options.foreground);
    this.#state = { link: "connecting", failure: null, end: null, terminal: options.terminal };
  }

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  state = (): TerminalSessionState => this.#state;

  get empty(): boolean {
    return this.#state.terminal === null && !this.#starting;
  }

  async start(size: TerminalSize): Promise<void> {
    this.resize(size);
    if (this.#starting || this.#stream || this.#dropped || this.#state.end) return;
    const { calls, createKey } = this.#options;
    const known = this.#state.terminal;
    if (known) {
      this.#follow(attachTerminalStream(calls, this.#gate, this.#events(), known), null);
      return;
    }
    this.#starting = true;
    this.#set({ failure: null });
    try {
      const stream = await openTerminalStream(calls, this.#gate, this.#events(), createKey, {
        ...size,
        cwd: this.#options.cwd,
      });
      if (this.#dropped) return void stream.close();
      this.#follow(stream, size);
    } catch (failure) {
      if (!this.#dropped) this.#set({ failure });
    } finally {
      this.#starting = false;
    }
  }

  /** False when the terminal takes no input: a command that waits for the connection would run without a sign. */
  write = (data: string): boolean => {
    if (this.#state.link !== "connected" || !this.#stream) return false;
    const taken = this.#stream.write(data);
    if (taken) this.#tooLong = false;
    return taken;
  };

  /** The last input was refused because too much text waits for the host. */
  get inputTooLong(): boolean {
    return this.#tooLong;
  }

  resize(size: TerminalSize): void {
    if (this.#size?.cols === size.cols && this.#size.rows === size.rows) return;
    this.#size = size;
    this.#stream?.resize(size.cols, size.rows);
  }

  /** Shows the terminal in a view. A view that is ready again, for example after a reload, gets the output again. */
  show(view: TerminalView): void {
    this.#releaseUnshown();
    this.#view = view;
    view.replay(this.#transcript.text());
    this.#updateGate();
  }

  hide(view: TerminalView): void {
    if (this.#view !== view) return;
    this.#view = null;
    this.#releaseUnshown();
    this.#updateGate();
  }

  shown(length: number): void {
    const counted = Math.min(length, this.#unshown);
    this.#unshown -= counted;
    if (counted > 0) this.#stream?.shown(counted);
  }

  setOnline(online: boolean): void {
    if (this.#online === online) return;
    this.#online = online;
    if (online) this.#gate.wake();
    this.#updateLink();
  }

  setForeground(foreground: boolean): void {
    this.#foreground = foreground;
    this.#updateGate();
  }

  async close(): Promise<void> {
    const { terminal, end } = this.#state;
    this.#dropped = true;
    const closing = this.#stream
      ? this.#stream.close()
      : terminal && !end
        ? this.#options.calls.close({ id: terminal.id }).catch(() => undefined)
        : undefined;
    this.#gate.set(true);
    await closing;
  }

  drop(): void {
    this.#dropped = true;
    this.#view = null;
    this.#stream?.detach();
  }

  #events(): TerminalStreamEvents {
    return {
      onData: (data, kept) => this.#show(data, kept),
      onGap: () => {
        const note = `\r\n${DIM}${this.#options.gapText()}${RESET}\r\n`;
        this.#transcript.add(note);
        if (this.#view) {
          this.#unshown += note.length;
          this.#view.write(note, true);
        }
      },
      onLink: (link) => {
        this.#lost = link === "reconnecting";
        this.#updateLink();
      },
      onRefused: () => {
        this.#tooLong = true;
      },
      onEnd: (end) => this.#set({ end, link: "ended" }),
    };
  }

  #follow(stream: TerminalStream, sent: TerminalSize | null): void {
    this.#stream = stream;
    this.#set({ terminal: stream.terminal });
    this.#updateGate();
    this.#updateLink();
    const size = this.#size;
    if (size && (size.cols !== sent?.cols || size.rows !== sent.rows)) stream.resize(size.cols, size.rows);
  }

  #show(data: string, kept: boolean): void {
    this.#transcript.add(data);
    if (!this.#view) {
      this.#stream?.shown(data.length);
      return;
    }
    this.#unshown += data.length;
    this.#view.write(data, kept);
  }

  #releaseUnshown(): void {
    this.shown(this.#unshown);
  }

  #updateGate(): void {
    this.#gate.set(this.#foreground && (this.#view !== null || this.#stream === null));
  }

  #updateLink(): void {
    if (this.#state.end) return;
    this.#set({ link: !this.#stream ? "connecting" : this.#lost || !this.#online ? "reconnecting" : "connected" });
  }

  #set(change: Partial<TerminalSessionState>): void {
    this.#state = { ...this.#state, ...change };
    for (const listener of [...this.#listeners]) listener();
  }
}
