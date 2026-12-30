export type RemoteToolAccess = "allowed" | "unsupported" | "forbidden" | "unknown";

/**
 * May this person use the terminals and dev servers of a server? The owner may. The owner can also allow admins: only
 * the host knows this, so the phone asks it with one list request (`probe`). Everybody else may not.
 */
export function remoteToolAccess(input: {
  supported: boolean;
  role: string | null | undefined;
  probe: "allowed" | "forbidden" | "unknown";
}): RemoteToolAccess {
  if (!input.supported) return "unsupported";
  if (input.role === "owner") return "allowed";
  if (input.role !== "admin") return "forbidden";
  return input.probe;
}
