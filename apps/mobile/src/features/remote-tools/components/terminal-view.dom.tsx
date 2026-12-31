"use dom";

import { TERMINAL_LIMITS } from "@codebot/contracts/ipc";
import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import { type DOMImperativeFactory, useDOMImperativeHandle } from "expo/dom";
import { type Ref, useEffect, useRef } from "react";
import type { TerminalModes } from "../model/terminal-keys";
import { TERMINAL_FONT, type TerminalAppearance, terminalTheme } from "../model/terminal-look";
import { connectTerminalTouch } from "../model/terminal-touch";
import { createTerminalWriter } from "../model/terminal-writer";
import { XTERM_STYLE } from "../model/xterm-style";

type BridgeValue = Parameters<DOMImperativeFactory[string]>[0];

export type TerminalViewHandle = {
  replay: (text: BridgeValue) => void;
  write: (data: BridgeValue, kept: BridgeValue) => void;
  clearSelection: () => void;
  scrollToEnd: () => void;
  copyScreen: () => void;
};

interface TerminalDomViewProps {
  ref?: Ref<TerminalViewHandle>;
  appearance: TerminalAppearance;
  background: string;
  foreground: string;
  fontSize: number;
  label: string;
  screenReader: boolean;
  onReady: () => Promise<void>;
  onSize: (cols: number, rows: number) => Promise<void>;
  onReply: (data: string) => Promise<void>;
  onShown: (length: number) => Promise<void>;
  onModes: (modes: TerminalModes) => Promise<void>;
  onTap: () => Promise<void>;
  onSelect: (text: string) => Promise<void>;
  onScreenText: (text: string) => Promise<void>;
  onAtEnd: (atEnd: boolean) => Promise<void>;
  dom?: import("expo/dom").DOMProps;
}

const SCROLLBACK = 5_000;
const RESIZE_PAUSE_MS = 120;
const PAGE_STYLE = `${XTERM_STYLE}
html, body { height: 100%; margin: 0; overflow: hidden; overscroll-behavior: none; }
.xterm, .xterm * { touch-action: none; -webkit-touch-callout: none; -webkit-user-select: none; user-select: none; }
`;

interface OpenView {
  terminal: Terminal;
  fit: () => void;
  toEnd: () => void;
  writer: ReturnType<typeof createTerminalWriter>;
}

function screenText(terminal: Terminal): string {
  const buffer = terminal.buffer.active;
  let text = "";
  for (let row = 0; row < terminal.rows; row += 1) {
    const line = buffer.getLine(buffer.viewportY + row);
    if (!line) break;
    text += `${line.isWrapped || row === 0 ? "" : "\n"}${line.translateToString(!buffer.getLine(buffer.viewportY + row + 1)?.isWrapped)}`;
  }
  return text.trimEnd();
}

/** The terminal of the desktop app (xterm.js) in a web view. All of it is in the app: it loads nothing. */
export default function TerminalDomView(props: TerminalDomViewProps) {
  const { appearance, background, foreground, fontSize, label, screenReader } = props;
  const area = useRef<HTMLDivElement>(null);
  const view = useRef<OpenView>(null);
  const latest = useRef(props);
  latest.current = props;

  useDOMImperativeHandle<TerminalViewHandle>(
    props.ref ?? null,
    () => ({
      replay: (text) => view.current?.writer.replay(String(text)),
      write: (data, kept) => view.current?.writer.write(String(data), kept === true),
      clearSelection: () => view.current?.terminal.clearSelection(),
      scrollToEnd: () => view.current?.toEnd(),
      copyScreen: () => {
        if (view.current) void latest.current.onScreenText(screenText(view.current.terminal));
      },
    }),
    [],
  );

  useEffect(() => {
    const element = area.current;
    if (!element) return;
    const first = latest.current;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const terminal = new Terminal({
      cursorBlink: false,
      cursorInactiveStyle: "block",
      fontFamily: TERMINAL_FONT,
      fontSize: first.fontSize,
      // A link in the output does not open a page: the output comes from programs on the server.
      linkHandler: { activate: () => undefined },
      screenReaderMode: first.screenReader,
      scrollback: SCROLLBACK,
      theme: terminalTheme(first.appearance, first.background, first.foreground),
    });
    const fitAddon = new FitAddon();
    terminal.loadAddon(fitAddon);
    terminal.open(element);
    // The native text field types. The field of xterm would open a second keyboard.
    if (terminal.textarea) {
      terminal.textarea.disabled = true;
      terminal.textarea.tabIndex = -1;
    }

    let modes = "";
    const reportModes = () => {
      const { applicationCursorKeysMode: cursorKeys, bracketedPasteMode: bracketedPaste } = terminal.modes;
      const next = `${cursorKeys}:${bracketedPaste}`;
      if (next === modes) return;
      modes = next;
      void latest.current.onModes({ cursorKeys, bracketedPaste });
    };
    let atEnd = true;
    const reportEnd = () => {
      const buffer = terminal.buffer.active;
      const next = buffer.viewportY >= buffer.baseY;
      if (next === atEnd) return;
      atEnd = next;
      void latest.current.onAtEnd(next);
    };
    const writer = createTerminalWriter(terminal, {
      onReply: (data) => void latest.current.onReply(data),
      onShown: (length) => void latest.current.onShown(length),
      onParsed: () => {
        reportModes();
        reportEnd();
      },
    });

    let size = "";
    const fitScreen = () => {
      const proposed = fitAddon.proposeDimensions();
      if (!proposed || !Number.isFinite(proposed.cols) || !Number.isFinite(proposed.rows)) return;
      const inRange = (value: number) => Math.min(TERMINAL_LIMITS.maxSize, Math.max(TERMINAL_LIMITS.minSize, value));
      const cols = inRange(proposed.cols);
      const rows = inRange(proposed.rows);
      if (cols !== terminal.cols || rows !== terminal.rows) terminal.resize(cols, rows);
      if (size === `${cols}:${rows}`) return;
      size = `${cols}:${rows}`;
      void latest.current.onSize(cols, rows);
    };
    let pause: ReturnType<typeof setTimeout> | undefined;
    const observer = new ResizeObserver(() => {
      clearTimeout(pause);
      pause = setTimeout(fitScreen, RESIZE_PAUSE_MS);
    });
    const disconnectTouch = connectTerminalTouch(
      terminal,
      element,
      {
        onTap: () => void latest.current.onTap(),
        onSelect: (text) => void latest.current.onSelect(text),
        onScrolled: reportEnd,
      },
      reducedMotion,
    );
    const toEnd = () => {
      terminal.scrollToBottom();
      reportEnd();
    };
    view.current = { terminal, fit: fitScreen, toEnd, writer };
    fitScreen();
    observer.observe(element);
    void latest.current.onReady();
    return () => {
      clearTimeout(pause);
      observer.disconnect();
      disconnectTouch();
      view.current = null;
      terminal.dispose();
    };
  }, []);

  useEffect(() => {
    if (view.current) view.current.terminal.options.theme = terminalTheme(appearance, background, foreground);
  }, [appearance, background, foreground]);

  useEffect(() => {
    if (!view.current || view.current.terminal.options.fontSize === fontSize) return;
    view.current.terminal.options.fontSize = fontSize;
    view.current.fit();
  }, [fontSize]);

  useEffect(() => {
    if (view.current) view.current.terminal.options.screenReaderMode = screenReader;
  }, [screenReader]);

  return (
    <>
      <style>{PAGE_STYLE}</style>
      <div role="application" aria-label={label} style={{ position: "fixed", inset: 0, background }}>
        <div ref={area} style={{ position: "absolute", inset: "4px 8px" }} />
      </div>
    </>
  );
}
