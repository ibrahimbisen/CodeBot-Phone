import {
  CODEBOT_AGENT_TEMPLATE_PATH_PREFIX,
  createAgentTemplateShareUrl,
  parseAgentTemplateUrl,
} from "@codebot/contracts/agent-template-links";
import { parseMobileConnectUrl } from "@codebot/contracts/mobile-connect";
import { createPluginShareUrl, parsePluginUrl } from "@codebot/contracts/plugin-links";
import { readInvite } from "./invite-link";

export type IncomingLink =
  | { kind: "invite"; url: string }
  | { kind: "pairing"; url: string }
  | { kind: "plugin"; url: string }
  | { kind: "template"; url: string; templateId: string }
  | { kind: "invalid" };

function parseIncomingLink(value: string): IncomingLink {
  const invite = readInvite(value, undefined);
  if (invite.kind === "invite") return invite;
  try {
    const templateId = parseAgentTemplateUrl(value);
    return { kind: "template", url: createAgentTemplateShareUrl(templateId), templateId };
  } catch {}
  try {
    const url = new URL(value);
    const pairing = parseMobileConnectUrl(value);
    if (pairing && url.username === "" && url.password === "" && url.port === "") {
      return { kind: "pairing", url: value };
    }
    return { kind: "plugin", url: createPluginShareUrl(parsePluginUrl(value)) };
  } catch {
    return { kind: "invalid" };
  }
}

const requests = new Map<string, IncomingLink>();
let sequence = 0;
export function rememberIncomingLink(link: IncomingLink): string {
  if (link.kind !== "invalid") {
    for (const [id, pending] of requests) {
      if (pending.kind === link.kind && pending.url === link.url) return id;
    }
  }
  const id = String(++sequence);
  requests.set(id, link);
  if (requests.size > 8) {
    const oldest = requests.keys().next().value;
    if (oldest) requests.delete(oldest);
  }
  return id;
}

export function readIncomingLink(id: string | undefined): IncomingLink {
  return (id && requests.get(id)) || { kind: "invalid" };
}

export function forgetIncomingLink(id: string | undefined): void {
  if (id) requests.delete(id);
}

export function pendingSignInLinkId(): string | undefined {
  return [...requests].reverse().find(([, link]) => link.kind === "invite" || link.kind === "template")?.[0];
}

export function redirectIncomingLink(path: string, initial: boolean): string | null {
  if (path === "codebot://" || path === "codebot:///" || path === "codebot:") return initial ? "/" : null;
  if (/^exps?:\/\//u.test(path)) return path;
  if (path.startsWith("/") && !path.startsWith("//")) {
    const url = new URL(path, "https://codebot.invalid");
    if (
      url.pathname !== "/join" &&
      !url.pathname.startsWith("/plugins/") &&
      !url.pathname.startsWith(CODEBOT_AGENT_TEMPLATE_PATH_PREFIX)
    )
      return path;
    path = url.pathname === "/join" && url.search ? `codebot://join${url.search}` : url.toString();
  }
  return `/incoming-link?request=${rememberIncomingLink(parseIncomingLink(path))}`;
}
