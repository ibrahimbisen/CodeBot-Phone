import type { ChatAttachment } from "../components/use-chat-attachments";

/** The files of one composer. */
export class AttachmentList {
  private items: readonly ChatAttachment[];
  private readonly listeners = new Set<() => void>();

  constructor(items: readonly ChatAttachment[] = []) {
    this.items = items;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  get = (): readonly ChatAttachment[] => this.items;

  /** True while the saved files of the composer are read. */
  isLoading = (): boolean => false;

  set(items: readonly ChatAttachment[]): void {
    this.items = items;
    this.publish();
  }

  remove(ids: ReadonlySet<string>): void {
    if (this.items.some((item) => ids.has(item.id))) this.set(this.items.filter((item) => !ids.has(item.id)));
  }

  protected publish(): void {
    for (const listener of this.listeners) listener();
  }
}
