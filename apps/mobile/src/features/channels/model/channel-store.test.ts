import { CHANNEL_CHATS_CAPABILITY } from "@codebot/contracts/ipc";
import { CHANNEL_ROUTES } from "@codebot/contracts/team-protocol/channels-v1";
import { expect, it, vi } from "vitest";

vi.mock("../../workspace/model/agent-avatar-cache", () => ({}));
vi.mock("../../chat/model/question-prompt", () => ({}));

const { MobileChannelStore } = await import("./channel-store");

it("reads a group chat that changed while the app was in the background", async () => {
  const reads: string[] = [];
  const store = new MobileChannelStore(async (_method, path, decode) => {
    reads.push(path);
    if (path !== CHANNEL_ROUTES.list) throw new Error("No page.");
    return decode([]);
  });
  store.configure("a", [CHANNEL_CHATS_CAPABILITY]);
  store.observe("a", "notes");
  await vi.waitFor(() => expect(store.get("a").listed).toBe(true));
  await vi.waitFor(() => expect(store.get("a").loading).toBe(false));
  reads.length = 0;

  store.setActive(false);
  store.changed("a", "notes");
  await Promise.resolve();
  expect(reads).toEqual([]);

  store.setActive(true);
  expect(reads).toEqual([CHANNEL_ROUTES.list, CHANNEL_ROUTES.read]);
  store.setActive(true);
  await vi.waitFor(() => expect(store.get("a").error).not.toBeNull());
  expect(reads).toHaveLength(2);
});
