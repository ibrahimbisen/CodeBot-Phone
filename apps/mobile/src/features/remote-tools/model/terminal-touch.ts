import type { Terminal } from "@xterm/xterm";

interface TerminalTouchEvents {
  onTap: () => void;
  onSelect: (text: string) => void;
  onScrolled: () => void;
}

interface Cell {
  column: number;
  row: number;
}

const TAP_SLOP = 10;
const LONG_PRESS_MS = 420;
const FRICTION = 0.95;
const SLOWEST = 0.02;
const WORD = /[^\s"'`()[\]{}<>|;]/u;

/** xterm has no touch input. One finger scrolls, a tap types or clicks, and touch and hold selects. */
export function connectTerminalTouch(
  terminal: Terminal,
  area: HTMLElement,
  events: TerminalTouchEvents,
  reducedMotion: boolean,
): () => void {
  let start: { x: number; y: number } | null = null;
  let last = { y: 0, at: 0 };
  let speed = 0;
  let rest = 0;
  let moved = false;
  let anchor: { first: number; last: number } | null = null;
  let hold: ReturnType<typeof setTimeout> | undefined;
  let glide = 0;

  const screen = () => area.querySelector(".xterm-screen")?.getBoundingClientRect() ?? area.getBoundingClientRect();
  const cellHeight = () => screen().height / terminal.rows || 1;
  const cellAt = (x: number, y: number): Cell => {
    const box = screen();
    const place = (offset: number, size: number, count: number) =>
      Math.min(count - 1, Math.max(0, Math.floor((offset / size) * count)));
    return {
      column: place(x - box.left, box.width, terminal.cols),
      row: place(y - box.top, box.height, terminal.rows) + terminal.buffer.active.viewportY,
    };
  };
  const scroll = (pixels: number, x: number, y: number) => {
    rest += pixels / cellHeight();
    const lines = Math.trunc(rest);
    rest -= lines;
    if (lines === 0) return;
    if (terminal.buffer.active.type === "normal" && terminal.modes.mouseTrackingMode === "none") {
      terminal.scrollLines(lines);
      events.onScrolled();
      return;
    }
    // A full-screen program scrolls itself: xterm changes the wheel to mouse reports or arrow keys.
    for (let step = 0; step < Math.abs(lines); step += 1)
      terminal.element?.dispatchEvent(
        new WheelEvent("wheel", {
          deltaY: Math.sign(lines),
          deltaMode: WheelEvent.DOM_DELTA_LINE,
          clientX: x,
          clientY: y,
          bubbles: true,
          cancelable: true,
        }),
      );
  };
  const click = (x: number, y: number) => {
    const at = { clientX: x, clientY: y, button: 0, bubbles: true, cancelable: true };
    terminal.element?.dispatchEvent(new MouseEvent("mousedown", { ...at, buttons: 1, detail: 1 }));
    document.dispatchEvent(new MouseEvent("mouseup", at));
  };
  const wordAt = ({ column, row }: Cell) => {
    const line = terminal.buffer.active.getLine(row);
    const isWord = (at: number) => WORD.test(line?.getCell(at)?.getChars() ?? "");
    let first = column;
    let end = column;
    if (isWord(column)) {
      while (first > 0 && isWord(first - 1)) first -= 1;
      while (end < terminal.cols - 1 && isWord(end + 1)) end += 1;
    }
    return { first: row * terminal.cols + first, last: row * terminal.cols + end };
  };
  const select = (first: number, end: number) =>
    terminal.select(first % terminal.cols, Math.floor(first / terminal.cols), end - first + 1);
  const stopGlide = () => cancelAnimationFrame(glide);
  const stopHold = () => clearTimeout(hold);

  const onStart = (event: TouchEvent) => {
    event.preventDefault();
    stopGlide();
    stopHold();
    const touch = event.touches[0];
    if (!touch || event.touches.length > 1) {
      start = null;
      return;
    }
    start = { x: touch.clientX, y: touch.clientY };
    last = { y: touch.clientY, at: event.timeStamp };
    speed = 0;
    rest = 0;
    moved = false;
    anchor = null;
    hold = setTimeout(() => {
      if (!start || moved) return;
      anchor = wordAt(cellAt(start.x, start.y));
      select(anchor.first, anchor.last);
    }, LONG_PRESS_MS);
  };
  const onMove = (event: TouchEvent) => {
    event.preventDefault();
    const touch = event.touches[0];
    if (!start || !touch) return;
    if (anchor) {
      const { column, row } = cellAt(touch.clientX, touch.clientY);
      const at = row * terminal.cols + column;
      select(Math.min(anchor.first, at), Math.max(anchor.last, at));
      return;
    }
    if (!moved && Math.hypot(touch.clientX - start.x, touch.clientY - start.y) < TAP_SLOP) return;
    moved = true;
    stopHold();
    const pixels = last.y - touch.clientY;
    speed = pixels / Math.max(1, event.timeStamp - last.at);
    last = { y: touch.clientY, at: event.timeStamp };
    scroll(pixels, touch.clientX, touch.clientY);
  };
  const onEnd = (event: TouchEvent) => {
    event.preventDefault();
    stopHold();
    const from = start;
    start = null;
    if (!from || event.type === "touchcancel") return;
    if (anchor) {
      events.onSelect(terminal.getSelection());
      return;
    }
    if (!moved) {
      if (terminal.hasSelection()) {
        terminal.clearSelection();
        events.onSelect("");
      } else if (terminal.modes.mouseTrackingMode !== "none") click(from.x, from.y);
      else events.onTap();
      return;
    }
    if (reducedMotion || event.timeStamp - last.at > 60) return;
    let before = performance.now();
    const step = (now: number) => {
      const passed = now - before;
      before = now;
      speed *= FRICTION ** (passed / 16);
      if (Math.abs(speed) < SLOWEST) return;
      scroll(speed * passed, from.x, from.y);
      glide = requestAnimationFrame(step);
    };
    glide = requestAnimationFrame(step);
  };

  const listen = { capture: true, passive: false } as const;
  area.addEventListener("touchstart", onStart, listen);
  area.addEventListener("touchmove", onMove, listen);
  area.addEventListener("touchend", onEnd, listen);
  area.addEventListener("touchcancel", onEnd, listen);
  return () => {
    stopGlide();
    stopHold();
    area.removeEventListener("touchstart", onStart, listen);
    area.removeEventListener("touchmove", onMove, listen);
    area.removeEventListener("touchend", onEnd, listen);
    area.removeEventListener("touchcancel", onEnd, listen);
  };
}
