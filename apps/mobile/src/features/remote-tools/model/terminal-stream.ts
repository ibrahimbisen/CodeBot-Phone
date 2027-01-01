import {
  isRemoteTerminal,
  isRemoteTerminalInputWritten,
  isRemoteTerminalList,
  isRemoteTerminalOutput,
  type RemoteTerminal,
} from "@codebot/contracts/ipc";
import { REMOTE_TERMINALS_ROUTES } from "@codebot/contracts/team-protocol/remote-terminals-v1";
import {
  attachRemoteTerminal,
  openRemoteTerminal,
  type RemoteTerminalCalls,
  type RemoteTerminalClient,
  type RemoteTerminalEnd,
  type RemoteTerminalOptions,
  remoteTerminalFailure,
} from "@codebot/team-client/remote-terminal";
import { callHost, decoded, HostCallError, type HostConnection } from "./host-calls";
import type { TerminalGate } from "./terminal-gate";

export type { RemoteTerminal, RemoteTerminalCalls, RemoteTerminalEnd };

export interface TerminalSize {
  cols: number;
  rows: number;
}

/** The phone screens use only this part of the shared terminal client. A new version of the client changes this file. */
export interface TerminalStreamEvents {
  onData: (data: string, kept: boolean) => void;
  onGap: () => void;
  onLink: (link: "connected" | "reconnecting") => void;
  onEnd: (end: RemoteTerminalEnd) => void;
  onRefused: () => void;
}

export type TerminalStream = Pick<RemoteTerminalClient, "terminal" | "write" | "resize" | "shown" | "detach" | "close">;

/** The host sends at most 64 KB in one answer. A smaller answer is the end of the output that it kept. */
const FULL_ANSWER_BYTES = 60_000;

export function terminalCalls(connection: () => HostConnection | null): RemoteTerminalCalls {
  const done = () => undefined;
  return {
    open: (input) => callHost(connection(), REMOTE_TERMINALS_ROUTES.open, decoded(isRemoteTerminal), { ...input }),
    list: () => callHost(connection(), REMOTE_TERMINALS_ROUTES.list, decoded(isRemoteTerminalList)),
    read: (input) =>
      callHost(connection(), REMOTE_TERMINALS_ROUTES.output, decoded(isRemoteTerminalOutput), { ...input }),
    write: (input) =>
      callHost(connection(), REMOTE_TERMINALS_ROUTES.input, decoded(isRemoteTerminalInputWritten), { ...input }),
    resize: (input) => callHost(connection(), REMOTE_TERMINALS_ROUTES.resize, done, { ...input }),
    close: (input) => callHost(connection(), REMOTE_TERMINALS_ROUTES.close, done, { ...input }),
  };
}

function options(
  calls: RemoteTerminalCalls,
  gate: TerminalGate,
  events: TerminalStreamEvents,
  createKey: () => string,
  attached: boolean,
): RemoteTerminalOptions {
  let catchingUp = attached;
  let kept = attached;
  let afterBreak = false;
  let heldLoss = false;
  return {
    calls: {
      ...calls,
      read: async (input) => {
        // After a break the host answers at once, so that a quiet terminal does not stay on "Reconnecting" for 10 s.
        afterBreak ||= !gate.isOpen;
        await gate.whenOpen();
        const quick = afterBreak;
        afterBreak = true;
        const output = await calls.read(quick ? { ...input, waitMs: 0 } : input).catch((error: unknown) => {
          if (heldLoss) events.onLink("reconnecting");
          heldLoss = false;
          throw error;
        });
        heldLoss = false;
        afterBreak = false;
        kept = catchingUp;
        if (output.next - output.from < FULL_ANSWER_BYTES) catchingUp = false;
        return output;
      },
    },
    failure: (error) => (error instanceof HostCallError ? remoteTerminalFailure(error.status) : "closed"),
    onData: (data) => events.onData(data, kept),
    onGap: events.onGap,
    onLost: (lost) => {
      // A terminal that no screen shows reads nothing. That is not a lost connection.
      heldLoss = lost && !gate.isOpen;
      if (!heldLoss) events.onLink(lost ? "reconnecting" : "connected");
    },
    onRefused: events.onRefused,
    onEnd: events.onEnd,
    wait: gate.pause,
    createKey,
  };
}

export function openTerminalStream(
  calls: RemoteTerminalCalls,
  gate: TerminalGate,
  events: TerminalStreamEvents,
  createKey: () => string,
  input: TerminalSize & { cwd: string | null },
): Promise<TerminalStream> {
  const opening = options(calls, gate, events, createKey, false);
  let refused = false;
  return openRemoteTerminal(
    {
      ...opening,
      calls: {
        ...opening.calls,
        open: (request) =>
          calls.open(request).catch((error: unknown) => {
            refused = error instanceof HostCallError && error.status === 409;
            throw error;
          }),
      },
      // Too many open terminals: a new try after some seconds gives the same answer.
      failure: (error) => (refused ? "closed" : opening.failure(error)),
    },
    input,
  );
}

export function attachTerminalStream(
  calls: RemoteTerminalCalls,
  gate: TerminalGate,
  events: TerminalStreamEvents,
  terminal: RemoteTerminal,
): TerminalStream {
  return attachRemoteTerminal(
    options(calls, gate, events, () => "", true),
    terminal,
  );
}
