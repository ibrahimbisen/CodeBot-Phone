import { isDynamicRecord, isString } from "@codebot/contracts/runtime-values";
import {
  type TeamProtocolV2Json,
  teamProtocolV2AuthenticationTranscript,
} from "@codebot/contracts/team-protocol/webrtc-framing";
import { bytesToBase64Url } from "@codebot/team-client/base64";
import { createEd25519Identity, type Ed25519Identity, signEd25519 } from "@codebot/team-client/ed25519";
import {
  createRemoteTeamPeer,
  PATIENT_REPAIR_GRACE_MS,
  type RemoteTeamCommandResult,
} from "@codebot/team-client/remote-peer";
import { Effect } from "effect";
import { vi } from "vitest";

const HOST_ID = "host-1";
const CLIENT_FINGERPRINT = "CC:DD";
const HOST_NONCE = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const LATENCY_MS = 100;
const CONNECT_MS = 300;
const ICE_DISCONNECTED_MS = 5_000;
const ICE_FAILED_MS = 25_000;
const STEP_MS = 100;
const CHANNEL = {
  id: "notes",
  name: "Notes",
  title: "",
  instructions: "",
  members: [],
  leadAgentId: null,
  archived: false,
  revision: 1,
  createdAt: "2026-12-30T00:00:00.000Z",
};

interface HostRules {
  restartLimit: number;
  restartMemoryMs: number;
}

export const CURRENT_HOST: HostRules = { restartLimit: 10, restartMemoryMs: 10 * 60_000 };

interface HostLink {
  restarts: number;
  restartedAt: number;
  version: number;
  dropped: boolean;
}

interface HostState {
  running: boolean;
  refusesOldLinks: boolean;
  opened: number;
  left: string[];
  links: Map<string, HostLink>;
  copies: string[];
  restarts: number;
}

interface LinkLog {
  sessions: number;
  connections: number;
  updates: { at: number; state: string }[];
  repairs: { at: number; repairing: boolean }[];
}

interface SignalMessage {
  type: "ready" | "answer" | "disconnect" | "error";
  [key: string]: TeamProtocolV2Json;
}

interface HostFrame {
  type: "auth-ready" | "auth-confirmed" | "response";
  [key: string]: TeamProtocolV2Json | undefined;
}

export async function createLinkSimulator(options: { host?: HostRules; repairGraceMs?: number } = {}) {
  const rules = options.host ?? CURRENT_HOST;
  const identity: Ed25519Identity = await Effect.runPromise(
    createEd25519Identity((size) => new Uint8Array(size).fill(7)),
  );
  const network = { up: true, answerDelayMs: 0, trickle: false };
  const host: HostState = {
    running: true,
    refusesOldLinks: false,
    opened: 0,
    left: [],
    links: new Map(),
    copies: [],
    restarts: 0,
  };
  const log: LinkLog = {
    sessions: 0,
    connections: 0,
    updates: [],
    repairs: [],
  };
  const sockets = new Set<FakeSocket>();
  const connections = new Set<FakeConnection>();
  const later = (run: () => void, ms: number) => void setTimeout(run, ms);

  class FakeSocket {
    static readonly CONNECTING = 0;
    static readonly OPEN = 1;
    static readonly CLOSED = 3;
    readyState = FakeSocket.CONNECTING;
    onopen: (() => void) | null = null;
    onmessage: ((event: { data: string }) => void) | null = null;
    onerror: (() => void) | null = null;
    onclose: ((event?: { code: number }) => void) | null = null;
    #lost = !network.up;

    constructor() {
      sockets.add(this);
      later(() => {
        if (this.#lost || this.readyState !== FakeSocket.CONNECTING) return;
        this.readyState = FakeSocket.OPEN;
        this.onopen?.();
      }, CONNECT_MS);
    }

    lose() {
      this.#lost = true;
    }

    send(text: string) {
      if (this.readyState !== FakeSocket.OPEN) return;
      later(() => {
        if (!this.#lost) receiveSignal(this, JSON.parse(text));
      }, LATENCY_MS);
    }

    deliver(message: SignalMessage) {
      later(() => {
        if (!this.#lost && this.readyState === FakeSocket.OPEN)
          this.onmessage?.({ data: JSON.stringify({ version: 1, ...message }) });
      }, LATENCY_MS);
    }

    close() {
      this.readyState = FakeSocket.CLOSED;
      sockets.delete(this);
      later(() => this.onclose?.({ code: 1000 }), 0);
    }
  }

  class FakeChannel {
    readyState = "connecting";
    binaryType = "";
    bufferedAmount = 0;
    bufferedAmountLowThreshold = 0;
    onopen: (() => void) | null = null;
    onmessage: ((event: { data: string }) => void) | null = null;
    onerror: (() => void) | null = null;
    onclose: (() => void) | null = null;

    constructor(
      readonly label: string,
      readonly connection: FakeConnection,
    ) {}

    send(data: string) {
      this.connection.carry(() => void receiveFrame(this, JSON.parse(data)));
    }

    deliver(frame: HostFrame) {
      const data = JSON.stringify({ version: 2, ...frame });
      this.connection.carry(() => {
        this.connection.received += data.length;
        this.onmessage?.({ data });
      });
    }

    addEventListener() {}
    removeEventListener() {}
  }

  class FakeConnection {
    connectionState = "new";
    iceConnectionState = "new";
    iceGatheringState = "complete";
    signalingState = "stable";
    sctp = { maxMessageSize: 262_144 };
    localDescription: { sdp: string } | null = null;
    remoteDescription: { sdp: string } | null = null;
    onconnectionstatechange: (() => void) | null = null;
    onicecandidate = null;
    oniceconnectionstatechange = null;
    onicegatheringstatechange = null;
    received = 0;
    pair = 0;
    silent = false;
    channels: FakeChannel[] = [];
    #lost = false;
    #waiting: (() => void)[] = [];
    #receivedAt = Date.now();

    constructor() {
      connections.add(this);
      log.connections += 1;
    }

    get works() {
      return network.up && host.running && !this.#lost && !this.silent && this.connectionState === "connected";
    }

    carry(run: () => void) {
      if (!this.works) this.#waiting.push(run);
      else later(() => (this.works ? run() : this.#waiting.push(run)), LATENCY_MS);
    }

    lose() {
      this.#lost = true;
      if (this.connectionState !== "connected") return;
      const { pair } = this;
      later(() => pair === this.pair && this.#lost && this.change("disconnected"), ICE_DISCONNECTED_MS);
      later(() => pair === this.pair && this.#lost && this.change("failed"), ICE_FAILED_MS);
    }

    change(next: string) {
      if (this.connectionState === "closed" || this.connectionState === next) return;
      this.connectionState = next;
      this.iceConnectionState = next;
      this.onconnectionstatechange?.();
    }

    createDataChannel(label: string) {
      const channel = new FakeChannel(label, this);
      this.channels.push(channel);
      return channel;
    }

    async createOffer() {
      return { type: "offer", sdp: `a=fingerprint:sha-256 ${CLIENT_FINGERPRINT}\r\n` };
    }

    async setLocalDescription(description: { sdp: string }) {
      this.localDescription = description;
    }

    async setRemoteDescription(description: { sdp: string }) {
      this.remoteDescription = description;
      later(() => {
        if (!network.up || !host.running || this.connectionState === "closed") return;
        this.#lost = false;
        this.silent = false;
        this.pair += 1;
        this.received = 1;
        this.#receivedAt = Date.now();
        this.change("connected");
        for (const channel of this.channels) {
          if (channel.readyState === "open") continue;
          channel.readyState = "open";
          channel.onopen?.();
        }
        for (const run of this.#waiting.splice(0)) this.carry(run);
      }, CONNECT_MS);
    }

    async addIceCandidate() {}
    restartIce() {}
    setConfiguration() {}

    async getStats() {
      const trickled = network.trickle && this.works ? Math.floor((Date.now() - this.#receivedAt) / 1_000) : 0;
      const id = `pair-${this.pair}`;
      return new Map<string, object>([
        ["transport", { type: "transport", selectedCandidatePairId: id }],
        [
          id,
          {
            id,
            type: "candidate-pair",
            bytesReceived: this.received + trickled,
            currentRoundTripTime: 0.2,
            localCandidateId: "local",
            remoteCandidateId: "remote",
          },
        ],
        ["local", { candidateType: "srflx" }],
        ["remote", { candidateType: "srflx" }],
      ]);
    }

    close() {
      this.connectionState = "closed";
      connections.delete(this);
      this.#waiting = [];
    }
  }

  function receiveSignal(socket: FakeSocket, message: { type: string; token?: string; connectionId?: string }) {
    if (message.type === "hello") {
      if (!host.running) return socket.deliver({ type: "error", code: "host_unavailable", message: "No host." });
      const connectionId = message.token?.startsWith("resume-")
        ? message.token.slice("resume-".length)
        : `connection-${++host.opened}`;
      if (host.refusesOldLinks && host.links.get(connectionId)?.dropped)
        return socket.deliver({ type: "error", code: "authentication_required", message: "The ticket is not valid." });
      return socket.deliver({
        type: "ready",
        connectionId,
        resumeToken: `resume-${connectionId}`,
        iceServers: [{ urls: "stun:stun.example" }],
        reconnectGraceMs: 10 * 60_000,
      });
    }
    if (message.type === "disconnect" && message.connectionId) {
      host.left.push(message.connectionId);
      host.links.delete(message.connectionId);
      return;
    }
    if (message.type !== "offer" || !message.connectionId || !host.running) return;
    const { connectionId } = message;
    const link = host.links.get(connectionId);
    if (!link) host.links.set(connectionId, { restarts: 0, restartedAt: Date.now(), version: 1, dropped: false });
    else if (link.dropped) {
      link.dropped = false;
      link.version += 1;
    } else {
      if (Date.now() - link.restartedAt > rules.restartMemoryMs) link.restarts = 0;
      link.restartedAt = Date.now();
      link.restarts += 1;
      host.restarts += 1;
      if (link.restarts > rules.restartLimit) return socket.deliver({ type: "disconnect", connectionId });
    }
    socket.deliver({
      type: "answer",
      connectionId,
      channel: "team",
      sdp: `a=fingerprint:sha-256 AA:0${host.links.get(connectionId)?.version ?? 1}\r\n`,
    });
  }

  async function receiveFrame(channel: FakeChannel, frame: { [key: string]: TeamProtocolV2Json }) {
    const { type, clientNonce, requestId, payload } = frame;
    if (type === "auth-init" && isString(frame.ticket) && isString(frame.clientPublicKey) && isString(clientNonce)) {
      const transcript = teamProtocolV2AuthenticationTranscript({
        hostId: HOST_ID,
        sessionId: frame.ticket.replace("ticket-", "session-"),
        ticket: frame.ticket,
        clientPublicKey: frame.clientPublicKey,
        clientNonce,
        hostNonce: HOST_NONCE,
        clientFingerprint: CLIENT_FINGERPRINT,
        hostFingerprint: channel.connection.remoteDescription?.sdp.split(" ")[1]?.trim() ?? "",
      });
      const signature = await Effect.runPromise(signEd25519(new TextEncoder().encode(transcript), identity.secretKey));
      channel.deliver({
        type: "auth-ready",
        clientNonce,
        hostNonce: HOST_NONCE,
        signature: bytesToBase64Url(signature),
      });
    }
    if (type === "auth-complete") channel.deliver({ type: "auth-confirmed", clientNonce, hostNonce: HOST_NONCE });
    if (type !== "request" || !isDynamicRecord(payload)) return;
    const { path, body } = payload;
    if (isDynamicRecord(body) && isString(body.operationId)) host.copies.push(body.operationId);
    const answer: TeamProtocolV2Json =
      path === "/v1/compatibility"
        ? { appVersion: "1.0.0", protocol: { minimum: 1, maximum: 8 }, capabilities: [] }
        : path === "/v1/agents"
          ? []
          : path === "/v1/channels/commands"
            ? CHANNEL
            : {};
    later(
      () => channel.deliver({ type: "response", requestId, result: { status: 200, body: answer } }),
      network.answerDelayMs,
    );
  }

  vi.stubGlobal("WebSocket", FakeSocket);
  vi.stubGlobal("RTCPeerConnection", FakeConnection);

  const peer = createRemoteTeamPeer(
    {
      current: {
        getBootstrap: async (_hostId, _key, existing) => {
          if (!network.up) throw new Error("No network.");
          if (!existing) log.sessions += 1;
          const sessionId = existing ?? `session-${log.sessions}`;
          return { sessionId, signalUrl: "wss://signal.example", ticket: sessionId.replace("session-", "ticket-") };
        },
        endSession: async () => undefined,
        onConnectionUpdate: async (update) => {
          log.updates.push({ at: Date.now(), state: update.state });
        },
        onPathRepair: async (_hostId, repairing) => {
          log.repairs.push({ at: Date.now(), repairing });
        },
        onTeamEvent: async () => undefined,
      },
    },
    { repairGraceMs: options.repairGraceMs ?? PATIENT_REPAIR_GRACE_MS },
  );
  let commands = 0;
  const nextId = () => `command-${++commands}`;

  async function pass(ms: number, step = STEP_MS) {
    for (let passed = 0; passed < ms; passed += step) {
      await vi.advanceTimersByTimeAsync(Math.min(step, ms - passed));
      await new Promise<void>((resolve) => setImmediate(() => resolve()));
    }
  }

  async function finish<T>(promise: Promise<T>, limitMs = 5 * 60_000): Promise<T> {
    let done = false;
    void promise.finally(() => {
      done = true;
    });
    for (let passed = 0; !done && passed < limitMs; passed += STEP_MS) await pass(STEP_MS);
    if (!done) throw new Error("The call did not finish.");
    return promise;
  }

  return {
    peer,
    host,
    log,
    network,
    pass,
    finish,
    connect: (): Promise<RemoteTeamCommandResult> =>
      peer.execute({ id: nextId(), type: "connect", hostId: HOST_ID, hostPublicKey: identity.publicKeyPem }),
    request: (method: string, path: string, body: TeamProtocolV2Json = {}, timeoutMs?: number) =>
      peer.execute({
        id: nextId(),
        type: "request",
        method,
        path,
        body,
        ...(timeoutMs === undefined ? {} : { timeoutMs }),
      }),
    losePath() {
      for (const socket of sockets) socket.lose();
      for (const connection of connections) connection.lose();
    },
    dropLinks() {
      for (const [connectionId, link] of host.links) {
        link.dropped = true;
        link.restarts = 0;
        for (const socket of sockets) socket.deliver({ type: "disconnect", connectionId });
      }
      for (const connection of connections) connection.lose();
    },
    leave: () => peer.execute({ id: nextId(), type: "leave" }),
    async connectAgain(limitMs = 60_000) {
      const from = Date.now();
      while (Date.now() - from < limitMs) {
        const result = await this.finish(this.connect());
        if (result.ok) return Date.now() - from;
      }
      throw new Error("The phone did not connect again.");
    },
    silencePath() {
      for (const connection of connections) connection.silent = true;
    },
    async breakNetwork(ms: number) {
      network.up = false;
      this.losePath();
      await pass(ms);
      network.up = true;
    },
    lost: () => log.updates.filter((update) => update.state === "offline"),
    async repaired(limitMs = 60_000) {
      const from = Date.now();
      while (log.repairs.at(-1)?.repairing !== false && Date.now() - from < limitMs) await pass(STEP_MS);
      return Date.now() - from;
    },
  };
}
