import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLinkSimulator } from "./link-simulator";

const COMPATIBILITY = "/v1/compatibility";
const MINUTE = 60_000;

const note = (operationId: string) => ({
  type: "send",
  operationId,
  channelId: "notes",
  text: "Hello",
  recipientAgentId: null,
  replyToMessageId: null,
  attachmentDraftIds: [],
});

async function online(options?: Parameters<typeof createLinkSimulator>[0]) {
  const link = await createLinkSimulator(options);
  const connected = await link.finish(link.connect());
  expect(connected).toMatchObject({ ok: true });
  expect(await link.finish(link.request("GET", COMPATIBILITY))).toMatchObject({ ok: true, status: 200 });
  return link;
}

describe("the connection of the phone on weak internet", () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date", "performance"],
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("waits for an answer that takes 12 s without other data", async () => {
    const link = await online();
    link.network.answerDelayMs = 12_000;
    expect(await link.finish(link.request("GET", COMPATIBILITY, {}, 30_000))).toMatchObject({ ok: true });
    expect(link.lost()).toEqual([]);
    expect(link.log.connections).toBe(1);
  });

  it("does not repair a slow path while data still comes in", async () => {
    const link = await online();
    link.network.answerDelayMs = 45_000;
    link.network.trickle = true;
    expect(await link.finish(link.request("GET", COMPATIBILITY, {}, 30_000))).toMatchObject({ ok: true });
    expect(link.lost()).toEqual([]);
    expect(link.log.repairs).toEqual([]);
    expect(link.log.connections).toBe(1);
  });

  it("repairs a path that is silent before it makes a new connection", async () => {
    const link = await online();
    link.silencePath();
    expect(await link.finish(link.request("GET", COMPATIBILITY, {}, 30_000))).toMatchObject({ ok: true });
    expect(link.host.restarts).toBe(1);
    expect(link.lost()).toEqual([]);
    expect(link.log.connections).toBe(1);
    expect(link.log.repairs.map((repair) => repair.repairing)).toEqual([true, false]);
  });

  for (const seconds of [5, 10, 20, 40]) {
    it(`keeps the connection and delivers a message once over a break of ${seconds} s`, async () => {
      const link = await online();
      link.network.up = false;
      link.losePath();
      const sent = link.request("POST", "/v1/channels/commands", note("once"));
      await link.pass(seconds * 1_000);
      link.network.up = true;
      const back = Date.now();
      expect(await link.finish(sent)).toMatchObject({ ok: true, status: 200 });
      expect(Date.now() - back).toBeLessThan(15_000);
      expect(link.host.copies).toEqual(["once"]);
      expect(link.lost()).toEqual([]);
      expect(link.log.connections).toBe(1);
      expect(link.log.sessions).toBe(1);
    });
  }

  it("ends the repair of a server that is off within 60 s", async () => {
    const link = await online();
    const off = Date.now();
    link.host.running = false;
    link.losePath();
    await link.pass(59_000);
    expect(link.lost()).toEqual([]);
    await link.pass(3_000);
    expect(link.lost()).toHaveLength(1);
    expect((link.lost()[0]?.at ?? 0) - off).toBeLessThanOrEqual(61_000);
  });

  it("keeps the shorter limit for a client that does not ask for more patience", async () => {
    const link = await online({ repairGraceMs: 15_000 });
    link.host.running = false;
    link.losePath();
    await link.pass(21_000);
    expect(link.lost()).toHaveLength(1);
  });

  it("keeps the connection after a short time in the background", async () => {
    const link = await online();
    link.peer.setActive(false);
    await link.pass(20_000);
    link.peer.setActive(true);
    expect(await link.finish(link.connect())).toMatchObject({ ok: true, kept: true });
    expect(await link.finish(link.request("GET", COMPATIBILITY, {}, 30_000))).toMatchObject({ ok: true });
    expect(link.log.connections).toBe(1);
    expect(link.host.restarts).toBe(0);
  });

  it("repairs the connection after 5 minutes in the background", async () => {
    const link = await online();
    link.peer.setActive(false);
    link.losePath();
    await link.pass(5 * MINUTE, 1_000);
    link.peer.setActive(true);
    const back = Date.now();
    expect(await link.finish(link.connect())).toMatchObject({ ok: true, kept: true });
    expect(Date.now() - back).toBeLessThan(5_000);
    expect(link.lost()).toEqual([]);
    expect(link.log.connections).toBe(1);
  });

  it("waits longer than 30 s for a repair after the return", async () => {
    const link = await online();
    link.peer.setActive(false);
    link.network.up = false;
    link.losePath();
    await link.pass(MINUTE, 1_000);
    link.peer.setActive(true);
    const connected = link.connect();
    await link.pass(40_000);
    link.network.up = true;
    expect(await link.finish(connected)).toMatchObject({ ok: true, kept: true });
    expect(link.log.connections).toBe(1);
  });

  it("makes a new connection on the same session after 13 minutes in the background", async () => {
    const link = await online();
    link.peer.setActive(false);
    link.losePath();
    await link.pass(13 * MINUTE, 1_000);
    link.peer.setActive(true);
    const back = Date.now();
    expect(await link.finish(link.connect())).toMatchObject({ ok: true });
    expect(Date.now() - back).toBeLessThan(5_000);
    expect(link.log.connections).toBe(2);
    expect(link.log.sessions).toBe(1);
  });

  it("asks for the data again when the background stopped a read", async () => {
    const link = await online();
    link.network.answerDelayMs = 5_000;
    const read = link.request("GET", "/v1/agents");
    await link.pass(1_000);
    link.peer.setActive(false);
    expect(await link.finish(read)).toMatchObject({ ok: false });
    link.peer.setActive(true);
    expect(await link.finish(link.connect())).toMatchObject({ ok: true, kept: false });
    expect(link.log.connections).toBe(1);
  });

  it("connects again at once when a host drops the link after 15 s and Signal still works", async () => {
    const link = await online();
    link.silencePath();
    await link.pass(15_000);
    link.dropLinks();
    await link.pass(500);
    expect(link.lost()).toHaveLength(1);
    expect(await link.connectAgain()).toBeLessThan(3_000);
    expect(link.log.sessions).toBe(1);
  });

  for (const refuses of [false, true]) {
    const answer = refuses ? "Signal refuses the old link" : "the host answers with a new key";
    it(`connects again quickly after a break of 20 s when the host dropped the link and ${answer}`, async () => {
      const link = await online();
      link.host.refusesOldLinks = refuses;
      link.network.up = false;
      link.losePath();
      await link.pass(15_000);
      link.dropLinks();
      await link.pass(5_000);
      link.network.up = true;
      link.peer.networkRestored();
      expect(await link.connectAgain()).toBeLessThan(3_000);
      expect(await link.finish(link.request("GET", COMPATIBILITY, {}, 30_000))).toMatchObject({ ok: true });
      expect(link.log.connections).toBe(2);
      expect(link.log.sessions).toBe(1);
    });

    it(`connects again quickly after 5 minutes in the background when ${answer}`, async () => {
      const link = await online();
      link.host.refusesOldLinks = refuses;
      link.peer.setActive(false);
      link.losePath();
      await link.pass(90_000, 1_000);
      link.dropLinks();
      await link.pass(3.5 * MINUTE, 1_000);
      link.peer.setActive(true);
      expect(await link.connectAgain()).toBeLessThan(3_000);
      expect(link.log.connections).toBe(2);
      expect(link.log.sessions).toBe(1);
    });
  }

  it("tells the host when a refresh in the background ends, and keeps the session", async () => {
    const link = await online();
    link.peer.setActive(false);
    expect(await link.finish(link.leave())).toMatchObject({ ok: true, kept: false });
    await link.pass(500);
    expect(link.host.left).toEqual(["connection-1"]);
    await link.pass(15 * MINUTE, 1_000);
    link.peer.setActive(true);
    expect(await link.connectAgain()).toBeLessThan(3_000);
    expect(link.log.sessions).toBe(1);
  });

  it("does not leave while the app is open or a message has no answer", async () => {
    const link = await online();
    expect(await link.finish(link.leave())).toMatchObject({ kept: true });
    link.network.answerDelayMs = 5_000;
    const sent = link.request("POST", "/v1/channels/commands", note("once"));
    await link.pass(1_000);
    link.peer.setActive(false);
    expect(await link.finish(link.leave())).toMatchObject({ kept: true });
    expect(await link.finish(sent)).toMatchObject({ ok: true, status: 200 });
    expect(link.host.left).toEqual([]);
    expect(link.host.copies).toEqual(["once"]);
  });

  it("keeps the connection over a network change", async () => {
    const link = await online();
    link.losePath();
    link.peer.networkMoved();
    await link.pass(10_000);
    expect(await link.finish(link.request("GET", COMPATIBILITY, {}, 30_000))).toMatchObject({ ok: true });
    expect(link.lost()).toEqual([]);
    expect(link.log.connections).toBe(1);
  });

  it("does more than 10 repairs in a long session without a new connection", async () => {
    const link = await online({ host: { restartLimit: Number.POSITIVE_INFINITY, restartMemoryMs: 0 } });
    for (let repair = 0; repair < 14; repair += 1) {
      await link.breakNetwork(8_000);
      await link.repaired();
      await link.pass(70_000, 1_000);
    }
    expect(link.host.restarts).toBeGreaterThanOrEqual(14);
    expect(link.lost()).toEqual([]);
    expect(link.log.connections).toBe(1);
  });

  it("makes a new connection when breaks follow each other without a stable minute", async () => {
    const link = await online({ host: { restartLimit: Number.POSITIVE_INFINITY, restartMemoryMs: 0 } });
    for (let repair = 0; repair < 11 && link.lost().length === 0; repair += 1) {
      await link.breakNetwork(8_000);
      await link.repaired(20_000);
      await link.pass(10_000, 1_000);
    }
    expect(link.host.restarts).toBeGreaterThanOrEqual(5);
    expect(link.host.restarts).toBeLessThanOrEqual(10);
    expect(link.lost()).toHaveLength(1);
  });

  it("connects again at once when a host of the current version closes the link at its 11th repair", async () => {
    const link = await online();
    for (let repair = 0; repair < 12 && link.lost().length === 0; repair += 1) {
      await link.breakNetwork(8_000);
      await link.repaired(20_000);
      await link.pass(70_000, 1_000);
    }
    expect(link.host.restarts).toBe(11);
    expect(link.lost()).toHaveLength(1);
    const lost = Date.now();
    expect(await link.finish(link.connect())).toMatchObject({ ok: true });
    expect(Date.now() - lost).toBeLessThan(5_000);
    expect(link.log.sessions).toBe(1);
  });
});
