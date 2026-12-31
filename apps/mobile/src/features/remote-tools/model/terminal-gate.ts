/** Lets the requests of a terminal wait while the app is in the background or no screen shows the terminal. */
export class TerminalGate {
  #open: boolean;
  readonly #entering = new Set<() => void>();
  readonly #pauses = new Set<() => void>();

  constructor(open: boolean) {
    this.#open = open;
  }

  get isOpen(): boolean {
    return this.#open;
  }

  set(open: boolean): void {
    if (this.#open === open) return;
    this.#open = open;
    if (!open) return;
    for (const enter of [...this.#entering]) enter();
    this.#entering.clear();
    this.wake();
  }

  /** Ends the pauses between two tries, because the connection is back. */
  wake(): void {
    for (const end of [...this.#pauses]) end();
  }

  whenOpen = (): Promise<void> =>
    this.#open ? Promise.resolve() : new Promise<void>((resolve) => this.#entering.add(resolve));

  pause = async (ms: number): Promise<void> => {
    await new Promise<void>((resolve) => {
      const end = () => {
        clearTimeout(timer);
        this.#pauses.delete(end);
        resolve();
      };
      const timer = setTimeout(end, ms);
      this.#pauses.add(end);
    });
    await this.whenOpen();
  };
}
