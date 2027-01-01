import { describe, expect, it, vi } from "vitest";
import { shareableInviteUrl } from "../../links/model/invite-link";
import { createInvitationService } from "./invitation-service";

const HOST = { hostId: "0b6f6d6e-1111-4222-8333-444455556666", devicePublicKey: "a2V5" };
const TOKEN = "t".repeat(43);

function sent(delivery: "app" | "link") {
  return {
    kind: "server",
    role: "admin",
    inviteId: "invite-1",
    email: "ann@example.test",
    userId: "user-1",
    name: "Ann",
    state: "sent",
    stateAt: 1,
    createdAt: 1,
    expiresAt: 2,
    delivery,
  };
}

function setup(answers: Record<string, { status?: number; body: unknown }>) {
  const calls: { path: string; method: string | undefined; body: unknown; auth: string | null }[] = [];
  const fetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push({
      path: url.pathname,
      method: init?.method,
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
      auth: new Headers(init?.headers).get("Authorization"),
    });
    const answer = answers[`${init?.method} ${url.pathname}`] ?? { status: 404, body: {} };
    return Response.json(answer.body, { status: answer.status ?? 200 });
  });
  const service = createInvitationService({
    apiUrl: "https://account.example.test",
    token: "session",
    fetch: Object.assign(fetch, { preconnect: () => undefined }),
  });
  return { service, calls };
}

const INVITATIONS = `/v2/remote/hosts/${HOST.hostId}/server-invitations`;
const CONFIG = { version: 1, email: false, serverInvitations: true };

describe("inviting a person by name through the account service", () => {
  it("sends the person and the role, and gives no link when the person gets it in the app", async () => {
    const { service, calls } = setup({
      [`POST ${INVITATIONS}`]: { status: 201, body: { inviteId: "invite-1", token: TOKEN, invitation: sent("app") } },
    });
    await expect(service.inviteToServer(HOST, "admin", { userId: "user-1" })).resolves.toEqual({
      inviteId: "invite-1",
      inviteUrl: null,
    });
    expect(calls).toEqual([
      { path: INVITATIONS, method: "POST", body: { role: "admin", userId: "user-1" }, auth: "Bearer session" },
    ]);
  });

  it("gives the link when the person does not use the app", async () => {
    const { service } = setup({
      [`POST ${INVITATIONS}`]: { status: 201, body: { inviteId: "invite-1", token: TOKEN, invitation: sent("link") } },
    });
    const { inviteUrl } = await service.inviteToServer(HOST, "member", { email: "ann@example.test" });
    expect(new URLSearchParams(shareableInviteUrl(inviteUrl ?? "").split("#")[1]).get("invite")).toBe(TOKEN);
  });

  it("keeps the code of a refusal", async () => {
    const { service } = setup({
      [`POST ${INVITATIONS}`]: { status: 429, body: { error: { code: "invite_limit_reached", message: "Too many." } } },
    });
    await expect(service.inviteToServer(HOST, "member", { userId: "user-1" })).rejects.toMatchObject({
      status: 429,
      code: "invite_limit_reached",
    });
  });

  it("lists the invitations, and says when this is not possible", async () => {
    const config = { "GET /v2/chat-invitations/config": { body: CONFIG } };
    const open = setup({ ...config, [`GET ${INVITATIONS}`]: { body: { invitations: [sent("app")] } } });
    await expect(open.service.serverInvitations(HOST.hostId)).resolves.toHaveLength(1);
    const refused = setup({ ...config, [`GET ${INVITATIONS}`]: { status: 403, body: {} } });
    await expect(refused.service.serverInvitations(HOST.hostId)).resolves.toBeNull();
    const old = setup({});
    await expect(old.service.serverInvitations(HOST.hostId)).resolves.toBeNull();
    const broken = setup({ "GET /v2/chat-invitations/config": { status: 503, body: {} } });
    await expect(broken.service.serverInvitations(HOST.hostId)).rejects.toMatchObject({ status: 503 });
  });

  it("has an empty list of people on a service without one", async () => {
    await expect(setup({}).service.directory()).resolves.toMatchObject({ people: [] });
  });
});
