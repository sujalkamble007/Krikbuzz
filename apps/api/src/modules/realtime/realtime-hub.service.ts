import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import type { IncomingMessage, Server } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocket, WebSocketServer } from "ws";
import { parseSeqCursor } from "@krikbuzz/database";
import { APP_ENV, type AppEnvironment } from "../../config/environment";
import { MatchesService } from "../matches/matches.service";
import type { BallEventPayload } from "../matches/matches.types";
import type { RealtimeClientState, RealtimeHubStats } from "./realtime.types";
import {
  type PubSubEnvelope,
  RedisPubSubBusService,
} from "./redis-pubsub-bus.service";

const MATCH_ID_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;
const MAX_PAYLOAD_BYTES = 16 * 1024;
const MAX_BUFFERED_BYTES = 1024 * 1024; // 1 MiB per socket
const MAX_PENDING_LIVE = 512;
const REPLAY_PAGE_SIZE = 128;
const REPLAY_LOW_WATER_BYTES = 128 * 1024;
const GAP_REPAIR_DELAY_MS = 25;
const MAX_GAP_WAIT_MS = 1000;
const HEARTBEAT_INTERVAL_MS = 25_000;
const STALE_DEMO_CHECK_MS = 1_000;
const STALE_DEMO_AFTER_MS = 3_000;

interface ConnectedClient {
  ws: WebSocket;
  matchId: string;
  mode: RealtimeClientState;
  lastSentSeq: bigint;
  pendingLive: Map<bigint, BallEventPayload>;
  gapTimer?: NodeJS.Timeout;
  gapStartedAt?: number;
  repairingGap: boolean;
  isAlive: boolean;
  closed: boolean;
}

@Injectable()
export class RealtimeHubService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RealtimeHubService.name);
  private readonly wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_PAYLOAD_BYTES,
  });
  private readonly rooms = new Map<string, Set<ConnectedClient>>();
  private readonly reconcilingRooms = new Map<string, Promise<void>>();
  private server?: Server;
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private demoReconcileTimer: NodeJS.Timeout | null = null;
  private demoActivityAt = 0;
  private shuttingDown = false;

  constructor(
    @Inject(APP_ENV) private readonly env: AppEnvironment,
    private readonly matches: MatchesService,
    private readonly pubsubBus: RedisPubSubBusService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.pubsubBus.start((envelope: PubSubEnvelope) => {
      if (envelope.kind === "ball") {
        this.deliverBallLocal(envelope.matchId, envelope.payload);
      } else {
        this.deliverEventLocal(envelope.matchId, envelope.payload);
      }
    });
  }

  getInstanceId(): string {
    return this.pubsubBus.getInstanceId();
  }

  isPubSubReady(): boolean {
    return this.pubsubBus.isReady();
  }

  attach(server: Server): void {
    if (this.server === server) {
      return;
    }
    this.server?.off("upgrade", this.handleUpgrade);
    this.server = server;
    this.shuttingDown = false;
    server.on("upgrade", this.handleUpgrade);
    this.startHeartbeat();
    this.startDemoReconciliation();
  }

  getStats(): RealtimeHubStats {
    const rooms: Record<string, number> = {};
    let totalClients = 0;

    for (const [matchId, clients] of this.rooms) {
      if (clients.size > 0) {
        rooms[matchId] = clients.size;
        totalClients += clients.size;
      }
    }

    return { totalClients, rooms };
  }

  broadcastBall(matchId: string, ball: BallEventPayload): void {
    this.deliverBallLocal(matchId, ball);
    void this.pubsubBus.publishBall(matchId, ball);
  }

  broadcastCommittedBall(matchId: string, ball: BallEventPayload): void {
    this.deliverBallLocal(matchId, ball);
  }

  async publishCommittedBall(
    matchId: string,
    ball: BallEventPayload,
  ): Promise<void> {
    this.deliverBallLocal(matchId, ball);
    await this.pubsubBus.publishBall(matchId, ball, true);
  }

  /**
   * Fan out non-ball events (such as leaderboard updates) to live clients only.
   * Does not touch replay buffers or ball sequence cursors.
   */
  broadcastEvent(
    matchId: string,
    event: { type: string; [key: string]: unknown },
  ): void {
    this.deliverEventLocal(matchId, event);
    void this.pubsubBus.publishEvent(matchId, event);
  }

  async publishCommittedEvent(
    matchId: string,
    event: { type: string; [key: string]: unknown },
  ): Promise<void> {
    this.deliverEventLocal(matchId, event);
    await this.pubsubBus.publishEvent(matchId, event, true);
  }

  private deliverBallLocal(matchId: string, ball: BallEventPayload): void {
    const room = this.rooms.get(matchId);
    if (!room || room.size === 0) {
      return;
    }
    if (matchId === "demo") this.demoActivityAt = Date.now();

    // Serialize once per room rather than per client for efficient fan-out.
    const serialized = JSON.stringify(ball);
    const ballSeq = BigInt(ball.seq);

    for (const client of room) {
      if (client.closed) {
        continue;
      }

      if (ballSeq <= client.lastSentSeq) {
        continue;
      }
      if (client.mode === "replaying" || ballSeq !== client.lastSentSeq + 1n) {
        this.bufferBall(client, ballSeq, ball);
      } else if (this.sendBallIfNew(client, ballSeq, serialized)) {
        this.drainPending(client);
      }
      if (client.mode === "live") this.scheduleGapRepair(client);
    }
  }

  private deliverEventLocal(
    matchId: string,
    event: { type: string; [key: string]: unknown },
  ): void {
    const room = this.rooms.get(matchId);
    if (!room || room.size === 0) {
      return;
    }

    const serialized = JSON.stringify(event);

    for (const client of room) {
      if (
        client.closed ||
        client.mode !== "live" ||
        client.ws.readyState !== WebSocket.OPEN
      ) {
        continue;
      }
      if (client.ws.bufferedAmount > MAX_BUFFERED_BYTES) {
        this.disconnectSlowClient(client);
        continue;
      }
      try {
        client.ws.send(serialized);
      } catch {
        this.disconnectSlowClient(client);
      }
    }
  }

  onModuleDestroy(): void {
    this.shuttingDown = true;

    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.demoReconcileTimer) {
      clearInterval(this.demoReconcileTimer);
      this.demoReconcileTimer = null;
    }

    this.server?.off("upgrade", this.handleUpgrade);
    this.server = undefined;

    for (const room of this.rooms.values()) {
      for (const client of room) {
        client.closed = true;
        this.clearGapTimer(client);
        client.pendingLive.clear();
        if (
          client.ws.readyState === WebSocket.OPEN ||
          client.ws.readyState === WebSocket.CONNECTING
        ) {
          client.ws.close(1001, "Going Away");
        }
      }
      room.clear();
    }
    this.rooms.clear();

    this.wss.close();
  }

  private readonly handleUpgrade = (
    request: IncomingMessage,
    socket: Duplex,
    head: Buffer,
  ): void => {
    void this.processUpgrade(request, socket, head);
  };

  private async processUpgrade(
    request: IncomingMessage,
    socket: Duplex,
    head: Buffer,
  ): Promise<void> {
    // Guard pre-upgrade socket errors so abrupt client disconnects never crash the process.
    const onPreUpgradeError = () => {};
    socket.on("error", onPreUpgradeError);

    if (this.shuttingDown) {
      this.reject(socket, 503, "Service Unavailable");
      return;
    }

    let url: URL;
    try {
      url = new URL(request.url ?? "/", "http://localhost");
    } catch {
      this.reject(socket, 400, "Bad Request");
      return;
    }

    if (url.pathname !== "/ws") {
      this.reject(socket, 404, "Not Found");
      return;
    }

    const origin = request.headers.origin;
    if (origin !== undefined && !this.env.origins.includes(origin)) {
      this.reject(socket, 403, "Forbidden");
      return;
    }

    const matchId = url.searchParams.get("matchId") ?? "";
    if (!matchId || !MATCH_ID_PATTERN.test(matchId)) {
      this.reject(socket, 400, "Bad Request");
      return;
    }

    const sinceRaw = url.searchParams.get("since");
    let sinceSeq: bigint;
    try {
      sinceSeq = parseSeqCursor(sinceRaw ?? "0");
    } catch {
      this.reject(socket, 400, "Bad Request");
      return;
    }

    let exists: boolean;
    try {
      exists = await this.matches.matchExists(matchId);
    } catch {
      this.logger.warn(`Failed to verify match ${matchId} during WS upgrade`);
      this.reject(socket, 503, "Service Unavailable");
      return;
    }

    if (!exists) {
      this.reject(socket, 404, "Not Found");
      return;
    }

    if (this.shuttingDown || socket.destroyed) {
      this.reject(socket, 503, "Service Unavailable");
      return;
    }

    socket.off("error", onPreUpgradeError);

    this.wss.handleUpgrade(request, socket, head, (ws) => {
      void this.onConnection(ws, matchId, sinceSeq);
    });
  }

  private async onConnection(
    ws: WebSocket,
    matchId: string,
    sinceSeq: bigint,
  ): Promise<void> {
    const client: ConnectedClient = {
      ws,
      matchId,
      mode: "replaying",
      lastSentSeq: sinceSeq,
      pendingLive: new Map(),
      repairingGap: false,
      isAlive: true,
      closed: false,
    };

    // Register before reading history so concurrent commits buffer instead of slipping past replay.
    this.addClient(client);

    ws.on("pong", () => {
      client.isAlive = true;
    });
    ws.on("close", () => {
      this.removeClient(client);
    });
    ws.on("error", () => {
      this.removeClient(client);
    });

    try {
      // Page socket catch-up separately from the complete REST history contract.
      // Large histories must not enqueue megabytes to a slow consumer at once.
      while (!client.closed) {
        const { balls } = await this.matches.getBallsSince(
          matchId,
          client.lastSentSeq.toString(),
          REPLAY_PAGE_SIZE,
        );
        for (const ball of balls) {
          if (client.closed) return;
          const ballSeq = BigInt(ball.seq);
          if (ballSeq <= client.lastSentSeq) continue;
          if (ballSeq !== client.lastSentSeq + 1n) {
            this.closeWithCleanup(client, 1011, "Replay sequence gap");
            return;
          }
          if (!this.sendBallIfNew(client, ballSeq, JSON.stringify(ball)))
            return;
          client.pendingLive.delete(ballSeq);
        }
        if (balls.length < REPLAY_PAGE_SIZE) break;
        if (!(await this.waitForReplayBuffer(client))) return;
      }

      if (!client.closed) {
        client.mode = "live";
        this.drainPending(client);
        this.scheduleGapRepair(client);
      }
    } catch (error) {
      if (client.closed) {
        return;
      }
      if (error instanceof NotFoundException) {
        this.closeWithCleanup(client, 1008, "Match not found");
      } else {
        this.logger.warn(
          `WS replay failed for match ${matchId} since ${sinceSeq.toString()}`,
        );
        this.closeWithCleanup(client, 1011, "Replay failed");
      }
    }
  }

  private async waitForReplayBuffer(client: ConnectedClient): Promise<boolean> {
    const deadline = Date.now() + MAX_GAP_WAIT_MS;
    while (
      !client.closed &&
      client.ws.bufferedAmount > REPLAY_LOW_WATER_BYTES
    ) {
      if (Date.now() >= deadline) {
        this.disconnectSlowClient(client);
        return false;
      }
      await new Promise<void>((resolve) => setTimeout(resolve, 10));
    }
    return !client.closed;
  }

  private bufferBall(
    client: ConnectedClient,
    seq: bigint,
    ball: BallEventPayload,
  ): void {
    if (client.pendingLive.has(seq)) return;
    if (client.pendingLive.size >= MAX_PENDING_LIVE) {
      this.disconnectSlowClient(client);
      return;
    }
    client.pendingLive.set(seq, ball);
  }

  private drainPending(client: ConnectedClient): void {
    if (client.closed) return;
    for (const seq of client.pendingLive.keys()) {
      if (seq <= client.lastSentSeq) client.pendingLive.delete(seq);
    }
    while (!client.closed) {
      const next = client.lastSentSeq + 1n;
      const ball = client.pendingLive.get(next);
      if (!ball) break;
      client.pendingLive.delete(next);
      if (!this.sendBallIfNew(client, next, JSON.stringify(ball))) return;
    }
    if (client.pendingLive.size === 0) this.clearGapTimer(client);
  }

  private clearGapTimer(client: ConnectedClient): void {
    if (client.gapTimer) clearTimeout(client.gapTimer);
    client.gapTimer = undefined;
    client.gapStartedAt = undefined;
  }

  private scheduleGapRepair(client: ConnectedClient): void {
    if (
      client.closed ||
      client.pendingLive.size === 0 ||
      client.gapTimer ||
      client.repairingGap
    )
      return;
    client.gapStartedAt ??= Date.now();
    client.gapTimer = setTimeout(() => {
      client.gapTimer = undefined;
      void this.repairGap(client);
    }, GAP_REPAIR_DELAY_MS);
    client.gapTimer.unref();
  }

  private async repairGap(client: ConnectedClient): Promise<void> {
    if (client.closed || client.pendingLive.size === 0) return;
    client.repairingGap = true;
    try {
      await this.reconcileRoom(client.matchId);
      this.drainPending(client);
    } catch {
      // A temporary storage failure can be retried; the cursor never skips missing balls.
    } finally {
      client.repairingGap = false;
    }
    if (client.closed || client.pendingLive.size === 0) return;
    if (Date.now() - (client.gapStartedAt ?? Date.now()) >= MAX_GAP_WAIT_MS) {
      this.closeWithCleanup(client, 1013, "Sequence gap; reconnect");
    } else {
      this.scheduleGapRepair(client);
    }
  }

  // Share durable history reads across clients and periodically repair terminal
  // missed Pub/Sub deliveries even when no later notification arrives.
  private reconcileRoom(matchId: string): Promise<void> {
    const existing = this.reconcilingRooms.get(matchId);
    if (existing) return existing;
    let since: bigint | undefined;
    for (const client of this.rooms.get(matchId) ?? []) {
      if (client.closed || client.mode !== "live") continue;
      if (since === undefined || client.lastSentSeq < since)
        since = client.lastSentSeq;
    }
    if (since === undefined) return Promise.resolve();
    const read = this.matches
      .getBallsSince(matchId, since.toString(), REPLAY_PAGE_SIZE)
      .then(({ balls }) => {
        for (const ball of balls) this.deliverBallLocal(matchId, ball);
      })
      .finally(() => this.reconcilingRooms.delete(matchId));
    this.reconcilingRooms.set(matchId, read);
    return read;
  }

  private sendBallIfNew(
    client: ConnectedClient,
    ballSeq: bigint,
    serialized: string,
  ): boolean {
    if (client.closed || client.ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    if (ballSeq <= client.lastSentSeq) {
      return true;
    }
    if (client.ws.bufferedAmount > MAX_BUFFERED_BYTES) {
      this.disconnectSlowClient(client);
      return false;
    }
    try {
      client.ws.send(serialized);
    } catch {
      this.disconnectSlowClient(client);
      return false;
    }
    client.lastSentSeq = ballSeq;
    return true;
  }

  private disconnectSlowClient(client: ConnectedClient): void {
    this.closeWithCleanup(client, 1013, "Slow consumer");
  }

  private closeWithCleanup(
    client: ConnectedClient,
    code: number,
    reason: string,
  ): void {
    const wasClosed = client.closed;
    this.removeClient(client);
    if (
      !wasClosed &&
      (client.ws.readyState === WebSocket.OPEN ||
        client.ws.readyState === WebSocket.CONNECTING)
    ) {
      client.ws.close(code, reason);
    }
  }

  private addClient(client: ConnectedClient): void {
    let room = this.rooms.get(client.matchId);
    if (!room) {
      room = new Set<ConnectedClient>();
      this.rooms.set(client.matchId, room);
    }
    room.add(client);
    if (client.matchId === "demo" && room.size === 1)
      this.demoActivityAt = Date.now();
  }

  private removeClient(client: ConnectedClient): void {
    client.closed = true;
    this.clearGapTimer(client);
    client.pendingLive.clear();

    const room = this.rooms.get(client.matchId);
    if (!room) {
      return;
    }
    room.delete(client);
    if (room.size === 0) {
      this.rooms.delete(client.matchId);
    }
  }

  private startHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
    }
    this.heartbeatTimer = setInterval(() => {
      for (const [matchId, room] of this.rooms) {
        for (const client of room) {
          if (client.closed || client.ws.readyState !== WebSocket.OPEN) {
            this.removeClient(client);
            continue;
          }
          if (!client.isAlive) {
            this.removeClient(client);
            client.ws.terminate();
            continue;
          }
          client.isAlive = false;
          client.ws.ping();
        }
        void this.reconcileRoom(matchId).catch(() => {
          this.logger.warn(
            `WS history reconciliation failed for match ${matchId}`,
          );
        });
      }
    }, HEARTBEAT_INTERVAL_MS);
    this.heartbeatTimer.unref?.();
  }

  private startDemoReconciliation(): void {
    if (this.demoReconcileTimer) clearInterval(this.demoReconcileTimer);
    this.demoReconcileTimer = setInterval(() => {
      if (
        !this.rooms.has("demo") ||
        Date.now() - this.demoActivityAt < STALE_DEMO_AFTER_MS
      )
        return;
      // Redis subscriber outages may lose an entire run of deliveries. Repair
      // from storage only when the always-live room has unexpectedly gone quiet.
      this.demoActivityAt = Date.now();
      void this.reconcileRoom("demo").catch(() => {
        this.logger.warn("WS demo history reconciliation failed");
      });
    }, STALE_DEMO_CHECK_MS);
    this.demoReconcileTimer.unref?.();
  }

  private reject(socket: Duplex, status: number, reason: string): void {
    if (!socket.destroyed) {
      socket.end(
        `HTTP/1.1 ${status} ${reason}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`,
      );
    }
  }
}
