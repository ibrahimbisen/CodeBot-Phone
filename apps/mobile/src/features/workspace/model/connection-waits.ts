import { isDynamicRecord, isString } from "@codebot/contracts/runtime-values";
import { sourceText } from "@codebot/i18n/source";

const CONNECTION_STOPS = new Set([
  sourceText("error.remote.appInBackground"),
  sourceText("error.remote.serverDisconnected"),
  sourceText("error.remote.selectedServerOffline"),
  sourceText("error.remote.connectionDropped"),
  sourceText("error.remote.attachmentConnectionChanged"),
]);

export function isConnectionStop(error: Error | null): boolean {
  return error !== null && CONNECTION_STOPS.has(error.message);
}

/** The host refused the request, so it did not do it. After a timeout or a server error (5xx) that is not sure. */
export function refusedByHost(error: unknown): boolean {
  return isDynamicRecord(error) && isString(error.reference) && /^http\/4(?!08)\d\d(?:\/|$)/u.test(error.reference);
}

interface ConnectionWait {
  resolve: () => void;
  reject: (error: Error) => void;
}

export class ConnectionUnavailableError extends Error {}

export type LinkState = "online" | "reconnecting" | "offline";

const READ_REPEATS = 3;
const STATE_DELAY_MS = 500;

export class ConnectionWaits {
  readonly #resuming = new Set<string>();
  readonly #waits = new Map<string, Set<ConnectionWait>>();
  readonly #repairing = new Set<string>();
  readonly #links = new Map<string, LinkState>();
  readonly #changes = new Set<() => void>();
  #active = true;

  setActive(active: boolean): void {
    this.#active = active;
    this.#changed();
  }

  setLink(serverId: string, state: LinkState): void {
    this.#links.set(serverId, state);
    this.#changed();
  }

  async readAgainAfterBreak<T>(serverId: string, read: () => Promise<T>): Promise<T> {
    for (let repeats = 0; ; repeats += 1) {
      try {
        await this.whenConnected(serverId);
        return await read();
      } catch (error) {
        if (repeats >= READ_REPEATS || !(error instanceof Error) || !isConnectionStop(error)) throw error;
        await new Promise((resolve) => setTimeout(resolve, STATE_DELAY_MS));
        if (!(await this.#linkReturns(serverId))) throw error;
      }
    }
  }

  async #linkReturns(serverId: string): Promise<boolean> {
    while (!this.#active || this.#links.get(serverId) === "reconnecting")
      await new Promise<void>((resolve) => {
        const changed = () => {
          this.#changes.delete(changed);
          resolve();
        };
        this.#changes.add(changed);
      });
    return this.#links.get(serverId) === "online";
  }

  #changed(): void {
    for (const changed of [...this.#changes]) changed();
  }

  whenConnected = (serverId: string): Promise<void> =>
    this.#resuming.has(serverId) || this.#repairing.has(serverId)
      ? new Promise<void>((resolve, reject) => {
          const waits = this.#waits.get(serverId) ?? new Set();
          waits.add({ resolve, reject });
          this.#waits.set(serverId, waits);
        })
      : Promise.resolve();

  setResuming(serverId: string, resuming: boolean): void {
    if (resuming) this.#resuming.add(serverId);
    else this.#resuming.delete(serverId);
  }

  setRepairing = (serverId: string, repairing: boolean): void => {
    if (repairing) {
      this.#repairing.add(serverId);
      return;
    }
    this.#repairing.delete(serverId);
    if (this.#links.get(serverId) === "online") this.settle(serverId, null);
  };

  settle = (serverId: string, error: Error | null): void => {
    if (error === null && this.#repairing.has(serverId)) return;
    const waits = this.#waits.get(serverId);
    if (!waits) return;
    this.#waits.delete(serverId);
    for (const wait of waits) {
      if (error) wait.reject(error);
      else wait.resolve();
    }
  };

  drop(serverId: string, error: Error): void {
    this.#resuming.delete(serverId);
    this.#repairing.delete(serverId);
    this.#links.delete(serverId);
    this.#changed();
    this.settle(serverId, error);
  }

  dropAll(error: Error): void {
    for (const serverId of [...this.#waits.keys()]) this.settle(serverId, error);
    this.#resuming.clear();
  }
}
