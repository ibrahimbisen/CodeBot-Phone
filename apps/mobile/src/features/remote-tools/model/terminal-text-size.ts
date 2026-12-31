import * as SecureStore from "expo-secure-store";
import { create } from "zustand";

export const TERMINAL_TEXT_SIZE = { smallest: 8, normal: 12, largest: 24 } as const;

const key = "codebot.mobile.terminal-text-size.v1";

function read(): number {
  try {
    const saved = Number(SecureStore.getItem(key) ?? Number.NaN);
    return saved >= TERMINAL_TEXT_SIZE.smallest && saved <= TERMINAL_TEXT_SIZE.largest
      ? saved
      : TERMINAL_TEXT_SIZE.normal;
  } catch {
    return TERMINAL_TEXT_SIZE.normal;
  }
}

export const useTerminalTextSize = create<{ value: number }>(() => ({ value: read() }));

export function changeTerminalTextSize(step: 1 | -1): void {
  const { value } = useTerminalTextSize.getState();
  const next = Math.min(TERMINAL_TEXT_SIZE.largest, Math.max(TERMINAL_TEXT_SIZE.smallest, value + step));
  if (next === value) return;
  useTerminalTextSize.setState({ value: next });
  SecureStore.setItemAsync(key, String(next)).catch(() => undefined);
}
