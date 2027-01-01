import { CODEBOT_INVITE_ORIGIN } from "@codebot/contracts/invite-links";
import { describe, expect, it } from "vitest";
import { readIncomingLink, redirectIncomingLink } from "./incoming-links";
import { readInvite, shareableInviteUrl } from "./invite-link";

const SERVICE = "https://account.example.test";
const SERVER = "0b6f6d6e-1111-4222-8333-444455556666";
const FINGERPRINT = "f".repeat(43);
const TOKEN = "t".repeat(43);
const FIELDS = `server=${SERVER}&fingerprint=${FINGERPRINT}&invite=${TOKEN}`;
const WEB = `${SERVICE}/join#${FIELDS}`;
const APP = `codebot://join?${new URLSearchParams({ api: `${SERVICE}/`, server: SERVER, fingerprint: FINGERPRINT, invite: TOKEN })}`;

function opened(path: string) {
  const route = redirectIncomingLink(path, true) ?? "";
  return readIncomingLink(new URL(route, "https://app.test").searchParams.get("request") ?? undefined);
}

describe("invitation links on the phone", () => {
  it("reads the web address that the computer app makes", () => {
    expect(readInvite(WEB, `${SERVICE}/`)).toEqual({ kind: "invite", url: APP });
    expect(readInvite(APP, SERVICE)).toEqual({ kind: "invite", url: APP });
  });

  it("opens the web address, signed in or not", () => {
    expect(opened(WEB)).toEqual({ kind: "invite", url: APP });
    expect(opened(APP)).toEqual({ kind: "invite", url: APP });
  });

  it("keeps the service when the system gives only the path", () => {
    expect(opened(`/join?${APP.split("?")[1]}`)).toEqual({ kind: "invite", url: APP });
  });

  it("finds the link in a pasted message", () => {
    expect(readInvite(`Come to my chat:\n${WEB}.\nSee you`, SERVICE)).toEqual({ kind: "invite", url: APP });
    expect(readInvite(`(${APP})`, SERVICE)).toEqual({ kind: "invite", url: APP });
    expect(readInvite(WEB.replaceAll("&", "&amp;"), SERVICE)).toEqual({ kind: "invite", url: APP });
  });

  it("reads the older web address of CodeBot", () => {
    const old = `${CODEBOT_INVITE_ORIGIN}/join?${APP.split("?")[1]}`;
    expect(readInvite(old, SERVICE)).toEqual({ kind: "invite", url: APP });
  });

  it("says when the link is from another account service", () => {
    expect(readInvite(WEB, "https://other.example.test")).toEqual({ kind: "otherService" });
  });

  it.each([
    WEB.replace("/join#", "/other#"),
    WEB.replace("/join#", "/join?api=x#"),
    WEB.replace("https://", "https://user:secret@"),
    WEB.replace("https://", "http://"),
    `${WEB}&invite=${TOKEN}`,
    `${WEB}&api=${SERVICE}`,
    WEB.replace(TOKEN, "short"),
    WEB.replace(SERVER, "server"),
    "",
    "hello",
  ])("refuses %s", (link) => {
    expect(readInvite(link, SERVICE)).toEqual({ kind: "invalid" });
  });

  it("shares a web address that a message app makes a link of", () => {
    expect(shareableInviteUrl(APP)).toBe(WEB);
    expect(shareableInviteUrl(WEB)).toBe(WEB);
  });
});
