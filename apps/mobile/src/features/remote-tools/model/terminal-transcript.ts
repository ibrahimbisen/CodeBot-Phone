const MAX_KEPT = 512 * 1024;
const TRIM_AT = MAX_KEPT + 128 * 1024;
// biome-ignore lint/suspicious/noControlCharactersInRegex: a mode of the terminal starts with Escape
const PRIVATE_MODES = /\u001b\[\?([\d;]+)([hl])/gu;

/**
 * The output that a terminal view needs to draw the terminal again. It stays in memory only. Lines that were removed
 * leave their modes (full-screen program, mouse, cursor keys), so that the rest draws in the correct mode.
 */
export class TerminalTranscript {
  #text = "";
  readonly #modes = new Map<string, string>();

  constructor(
    private readonly kept = MAX_KEPT,
    private readonly trimAt = TRIM_AT,
  ) {}

  add(data: string): void {
    this.#text += data;
    if (this.#text.length <= this.trimAt) return;
    const start = this.#text.length - this.kept;
    const cut = this.#text.indexOf("\n", start) + 1 || start;
    for (const [, modes = "", state = ""] of this.#text.slice(0, cut).matchAll(PRIVATE_MODES))
      for (const mode of modes.split(";")) {
        this.#modes.delete(mode);
        this.#modes.set(mode, state);
      }
    this.#text = this.#text.slice(cut);
  }

  text(): string {
    return [...this.#modes].map(([mode, state]) => `\u001b[?${mode}${state}`).join("") + this.#text;
  }
}
