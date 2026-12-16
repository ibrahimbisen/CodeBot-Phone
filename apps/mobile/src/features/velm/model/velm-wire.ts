import { isDynamicRecord, isString } from "@codebot/contracts/runtime-values";

export type VelmState = "disabled" | "stopped" | "starting" | "running" | "failed";

export interface VelmBoard {
  id: string;
  title: string;
  items: number;
  /** Milliseconds since the epoch, 0 when unknown. */
  modified: number;
  starred: boolean;
  space: string | null;
}

export interface VelmBoards {
  state: VelmState;
  boards: VelmBoard[];
}

export type VelmBoardPicture = { kind: "empty" } | { kind: "image"; uri: string };

const STATES: readonly VelmState[] = ["disabled", "stopped", "starting", "running", "failed"];

function invalid(): never {
  throw new Error("Invalid Velm answer.");
}

function stateOf(value: unknown): VelmState {
  return STATES.find((state) => state === value) ?? invalid();
}

function number(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0;
}

export function decodeVelmBoards(value: unknown): VelmBoards {
  if (!isDynamicRecord(value) || !Array.isArray(value.boards)) return invalid();
  const boards: VelmBoard[] = [];
  for (const row of value.boards) {
    if (!isDynamicRecord(row) || !isString(row.id) || row.id === "") continue;
    boards.push({
      id: row.id,
      title: isString(row.title) && row.title !== "" ? row.title : row.id,
      items: number(row.items),
      modified: number(row.modified),
      starred: row.starred === true,
      space: isString(row.space) && row.space !== "" ? row.space : null,
    });
  }
  return { state: stateOf(value.state), boards };
}

export function decodeVelmBoardPicture(value: unknown): VelmBoardPicture {
  if (!isDynamicRecord(value)) return invalid();
  if (value.kind === "empty") return { kind: "empty" };
  if (value.kind === "image" && value.mime === "image/png" && isString(value.base64)) {
    return { kind: "image", uri: `data:image/png;base64,${value.base64}` };
  }
  return invalid();
}

/** Starred boards first, then the most recently changed. */
export function sortVelmBoards(boards: readonly VelmBoard[]): VelmBoard[] {
  return [...boards].sort(
    (a, b) => Number(b.starred) - Number(a.starred) || b.modified - a.modified || a.title.localeCompare(b.title),
  );
}

export function searchVelmBoards(boards: readonly VelmBoard[], search: string): VelmBoard[] {
  const wanted = search.trim().toLowerCase();
  if (wanted === "") return [...boards];
  return boards.filter(
    (board) => board.title.toLowerCase().includes(wanted) || (board.space ?? "").toLowerCase().includes(wanted),
  );
}

/** The host sends no Velm events, so the list asks again at this interval while the screen is open. */
const REFRESH_MS = 15_000;
/** After errors the wait doubles each time, up to this limit. */
const REFRESH_MAX_MS = 120_000;

/** When to ask for the board list again. `false`: not at all (the screen is not visible). */
export function velmRefreshDelay(visible: boolean, failures: number): number | false {
  if (!visible) return false;
  return Math.min(REFRESH_MAX_MS, REFRESH_MS * 2 ** Math.max(0, Math.min(failures, 8)));
}
