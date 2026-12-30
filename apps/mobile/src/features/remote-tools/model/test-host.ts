import { isDynamicRecord } from "@codebot/contracts/runtime-values";
import type { HostConnection } from "./host-calls";

type Answer = { status: number; body: unknown };
type Body = Readonly<Record<string, unknown>>;

const turn = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Lets all requests and pauses that can go on go on. */
export async function settle(): Promise<void> {
  for (let index = 0; index < 20; index += 1) await turn();
}

/** A host for the tests: it keeps one shell and answers the same routes as the real one. */
export class TestHost implements HostConnection {
  readonly calls: { path: string; body: Body }[] = [];
  readonly written: string[] = [];
  output = "";
  inputSequence = 0;
  running = true;
  exitCode: number | null = null;
  terminals: { id: string; shell: string; cwd: string; startedAt: number; running: boolean }[] = [];
  /** An answer that comes in the place of the normal one. */
  refuse: ((path: string) => Answer | null) | null = null;
  online = true;
  /** The host gets the request, but its answer does not arrive. */
  losesAnswer: ((path: string) => boolean) | null = null;
  #waiting: (() => void)[] = [];

  paths(part: string): number {
    return this.calls.filter((call) => call.path.endsWith(part)).length;
  }

  print(text: string): void {
    this.output += text;
    this.wake();
  }

  end(code: number): void {
    this.running = false;
    this.exitCode = code;
    this.wake();
  }

  cut(): void {
    this.online = false;
    this.wake();
  }

  wake(): void {
    const waiting = this.#waiting;
    this.#waiting = [];
    for (const resolve of waiting) resolve();
  }

  async fetchRaw(_method: string, path: string, body: unknown = {}): Promise<Answer> {
    const input: Body = isDynamicRecord(body) ? body : {};
    this.calls.push({ path, body: input });
    if (!this.online) throw new Error("no connection");
    const refused = this.refuse?.(path);
    if (refused) return refused;
    const answer = await this.#answer(path, input);
    if (!this.online || this.losesAnswer?.(path)) throw new Error("no connection");
    return answer;
  }

  async #answer(path: string, input: Body): Promise<Answer> {
    if (path.endsWith("/open")) {
      const terminal = {
        id: `t${this.terminals.length + 1}`,
        shell: "zsh",
        cwd: typeof input.cwd === "string" ? input.cwd : "/home",
        startedAt: this.terminals.length + 1,
        running: true,
      };
      this.terminals.push(terminal);
      return { status: 200, body: terminal };
    }
    if (path.endsWith("/list")) return { status: 200, body: { terminals: this.terminals } };
    if (path.endsWith("/input")) {
      const sequence = Number(input.sequence);
      if (sequence === this.inputSequence + 1) {
        this.inputSequence = sequence;
        this.written.push(String(input.data));
      }
      return { status: 200, body: { sequence } };
    }
    if (path.endsWith("/output")) {
      const after = Number(input.after);
      if (this.output.length <= after && this.running && Number(input.waitMs) > 0)
        await new Promise<void>((resolve) => this.#waiting.push(resolve));
      return {
        status: 200,
        body: {
          data: this.output.slice(after),
          from: after,
          next: this.output.length,
          inputSequence: this.inputSequence,
          running: this.running,
          exitCode: this.exitCode,
        },
      };
    }
    return { status: 200, body: {} };
  }
}
