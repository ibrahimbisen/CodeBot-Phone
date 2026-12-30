import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { hostCallFailure } from "./host-calls";
import type { TerminalSession, TerminalSessionState } from "./terminal-session";
import { terminalSessions } from "./terminal-sessions";

const NOTHING = { subscribe: () => () => undefined, state: () => null };

export interface TerminalVisit {
  session: TerminalSession | null;
  state: TerminalSessionState | null;
  /** The list of terminals did not load, so there is no terminal to show. */
  problem: unknown;
  retry: () => void;
  openNew: () => void;
  show: (session: TerminalSession) => void;
}

/** The terminal that a screen shows. It comes back to the terminal that is open for the folder, or makes one. */
export function useTerminalVisit(serverId: string, folder: string | null, ready: boolean): TerminalVisit {
  const [session, setSession] = useState<TerminalSession | null>(null);
  const [problem, setProblem] = useState<unknown>(null);
  const current = useRef<TerminalSession | null>(null);
  const visits = useRef(0);

  const show = useCallback((next: TerminalSession) => {
    visits.current += 1;
    const before = current.current;
    if (before === next) return;
    current.current = terminalSessions.use(next);
    setProblem(null);
    setSession(next);
    if (before) terminalSessions.leave(before);
  }, []);
  const visit = useCallback(
    async (fresh: boolean) => {
      visits.current += 1;
      const order = visits.current;
      setProblem(null);
      try {
        const next = await terminalSessions.visit(serverId, current.current?.cwd ?? folder, fresh);
        if (order === visits.current) show(next);
      } catch (error) {
        if (order === visits.current) setProblem(error);
      }
    },
    [serverId, folder, show],
  );

  const waits = ready && session === null && problem === null;
  useEffect(() => {
    if (waits) void visit(false);
  }, [waits, visit]);
  // A visit that failed because of the connection starts again when the server is back.
  useEffect(() => {
    if (!ready) return;
    setProblem((before: unknown) => (hostCallFailure(before) === "offline" ? null : before));
    const failure = current.current?.state().failure;
    if (failure && hostCallFailure(failure) === "offline") void visit(false);
  }, [ready, visit]);
  useEffect(
    () => () => {
      visits.current += 1;
      if (current.current) terminalSessions.leave(current.current);
      current.current = null;
    },
    [],
  );

  const source = session ?? NOTHING;
  const state = useSyncExternalStore<TerminalSessionState | null>(source.subscribe, source.state, source.state);
  return {
    session,
    state,
    problem,
    retry: useCallback(() => void visit(false), [visit]),
    openNew: useCallback(() => void visit(true), [visit]),
    show,
  };
}
