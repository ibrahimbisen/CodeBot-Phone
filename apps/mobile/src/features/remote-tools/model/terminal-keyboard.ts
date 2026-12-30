import { typedChange } from "../../remote-desktop/model/remote-keys";
import {
  type KeyModifiers,
  keySequence,
  pasteSequence,
  type TerminalKey,
  type TerminalModes,
  typedSequence,
} from "./terminal-keys";

const RELEASED: KeyModifiers = { ctrl: false, alt: false };

/**
 * The keys of the terminal screen. Ctrl and Alt stay on the phone: they change the next key and then release. The host
 * never gets a held key, so no key can stay pressed there.
 */
export class TerminalKeyboard {
  modes: TerminalModes = { cursorKeys: false, bracketedPaste: false };
  #modifiers = RELEASED;
  readonly #listeners = new Set<() => void>();

  /** `send` returns false when the terminal takes no input at this time. */
  constructor(private readonly send: (data: string) => boolean) {}

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  modifiers = (): KeyModifiers => this.#modifiers;

  toggle(modifier: keyof KeyModifiers): void {
    this.#set({ ...this.#modifiers, [modifier]: !this.#modifiers[modifier] });
  }

  release = (): void => {
    if (this.#modifiers.ctrl || this.#modifiers.alt) this.#set(RELEASED);
  };

  key(key: TerminalKey): boolean {
    return this.#sendOnce(keySequence(key, this.#modifiers, this.modes.cursorKeys));
  }

  interrupt(): boolean {
    return this.#sendOnce("\u0003");
  }

  text(text: string): boolean {
    return text === "" || this.#sendOnce(typedSequence(text, this.#modifiers));
  }

  change(before: string, after: string): boolean {
    const { backspaces, text } = typedChange(before, after);
    if (backspaces === 0) return this.text(text);
    const removed = keySequence("backspace", RELEASED, false).repeat(backspaces);
    return this.#sendOnce(removed + typedSequence(text, this.#modifiers));
  }

  paste(text: string): boolean {
    this.release();
    return this.send(pasteSequence(text, this.modes.bracketedPaste));
  }

  #sendOnce(data: string): boolean {
    this.release();
    return this.send(data);
  }

  #set(next: KeyModifiers): void {
    this.#modifiers = next;
    for (const listener of [...this.#listeners]) listener();
  }
}
