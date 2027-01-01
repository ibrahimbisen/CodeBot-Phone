import { beforeEach, expect, it } from "vitest";
import { createKeptInvitation, isFinalRefusal, type KeptInvitationStorage } from "./kept-invitation";

const DAY = 24 * 60 * 60 * 1_000;
const link = (token: string) =>
  `codebot://join?${new URLSearchParams({
    api: "https://account.example.test/",
    server: "0b6f6d6e-1111-4222-8333-444455556666",
    fingerprint: "f".repeat(43),
    invite: token.repeat(43),
  })}`;
const FIRST = link("a");
const SECOND = link("b");

let stored: Map<string, string>;
let time: number;

function launch() {
  const storage: KeptInvitationStorage = {
    getItemAsync: async (key) => stored.get(key) ?? null,
    setItemAsync: async (key, value) => void stored.set(key, value),
    deleteItemAsync: async (key) => void stored.delete(key),
  };
  return createKeptInvitation(storage, () => time);
}

beforeEach(() => {
  stored = new Map();
  time = 1_000;
});

it("gives the link back after the phone closed the app", async () => {
  await launch().keep(FIRST);
  expect(await launch().restore()).toBe(FIRST);
});

it("deletes the link when it is used, refused or on sign-out", async () => {
  const app = launch();
  await app.keep(FIRST);
  await app.forget(FIRST);
  expect(stored.size).toBe(0);
  await app.keep(SECOND);
  await app.forget();
  expect(stored.size).toBe(0);
});

it("deletes a restored link too", async () => {
  await launch().keep(FIRST);
  const app = launch();
  await app.restore();
  await app.forget(FIRST);
  expect(stored.size).toBe(0);
});

it("keeps the newest link", async () => {
  await launch().keep(FIRST);
  const app = launch();
  const restoring = app.restore();
  await app.keep(SECOND);
  expect(await restoring).toBeNull();
  await app.forget(FIRST);
  expect(await launch().restore()).toBe(SECOND);
});

it("deletes an old or damaged link, and a new launch does not make it younger", async () => {
  await launch().keep(FIRST);
  time += 6 * DAY;
  const app = launch();
  expect(await app.restore()).toBe(FIRST);
  await app.keep(FIRST);
  time += 2 * DAY;
  expect(await launch().restore()).toBeNull();
  expect(stored.size).toBe(0);
  const key = "codebot.mobile.kept-invitation.v1";
  for (const damaged of ["{", "null", JSON.stringify({ url: "https://example.test", keptAt: time })]) {
    stored.set(key, damaged);
    expect(await launch().restore()).toBeNull();
    expect(stored.size).toBe(0);
  }
});

it("knows which refusals are final", () => {
  expect(isFinalRefusal({ code: "invite_invalid", message: "" })).toBe(true);
  expect(isFinalRefusal({ code: "invite_email_mismatch", message: "" })).toBe(true);
  expect(isFinalRefusal(new Error("The network connection was lost."))).toBe(false);
});
