import { isDynamicRecord, isString } from "@codebot/contracts/runtime-values";
import type { TeamProtocolV2Json } from "@codebot/contracts/team-protocol/webrtc-framing";

export interface HostConnection {
  fetchRaw(method: string, path: string, body?: TeamProtocolV2Json): Promise<{ status: number; body: unknown }>;
}

export type HostCallFailure = "offline" | "forbidden" | "refused" | "failed";

/** An answer of the host that is not a success. `status` is null when no answer came. */
export class HostCallError extends Error {
  constructor(
    readonly status: number | null,
    message: string,
  ) {
    super(message);
  }
}

export function hostCallFailure(error: unknown): HostCallFailure {
  if (!(error instanceof HostCallError)) return "failed";
  if (error.status === null) return "offline";
  if (error.status === 401 || error.status === 403) return "forbidden";
  return error.status < 500 ? "refused" : "failed";
}

export function decoded<T>(is: (value: unknown) => value is T): (value: unknown) => T {
  return (value) => {
    if (!is(value)) throw new HostCallError(400, "");
    return value;
  };
}

export async function callHost<T>(
  connection: HostConnection | null,
  path: string,
  decode: (value: unknown) => T,
  body: TeamProtocolV2Json = {},
): Promise<T> {
  if (!connection) throw new HostCallError(null, "");
  const answer = await connection.fetchRaw("POST", path, body).catch((error: unknown) => {
    throw new HostCallError(null, error instanceof Error ? error.message : "");
  });
  if (answer.status >= 400)
    throw new HostCallError(
      answer.status,
      isDynamicRecord(answer.body) && isString(answer.body.error) ? answer.body.error : "",
    );
  return decode(answer.body);
}
