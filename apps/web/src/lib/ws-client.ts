export type MatchSocketState =
  "connecting" | "catching_up" | "connected" | "reconnecting" | "closed";

export interface BallMessage {
  type: "ball";
  seq: number;
  [key: string]: unknown;
}

export interface MatchSocketOptions {
  matchId: string;
  initialSeq?: number;
  urlBuilder?: (matchId: string, since: number) => string;
  onBall?: (ball: BallMessage) => void;
  fetchHistory?: (since: number) => Promise<BallMessage[]>;
  applyBalls?: (balls: BallMessage[], isReplay: boolean) => boolean;
  stallMs?: number;
  ballStallMs?: number;
  onMessage?: (message: Record<string, unknown>) => void;
  onStateChange?: (state: MatchSocketState) => void;
  onGap?: (expectedSeq: number, receivedSeq: number) => void;
  baseReconnectDelayMs?: number;
  maxReconnectDelayMs?: number;
  maxReconnectAttempts?: number;
  rng?: () => number;
  WebSocketImpl?: typeof WebSocket;
}

export interface MatchSocketClient {
  getState(): MatchSocketState;
  getLastSeq(): number;
  reconnect(): void;
  close(): void;
}

const DEFAULT_BASE_DELAY_MS = 500;
const DEFAULT_MAX_DELAY_MS = 30_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isBallMessage(value: unknown): value is BallMessage {
  return (
    isRecord(value) &&
    value.type === "ball" &&
    typeof value.seq === "number" &&
    Number.isSafeInteger(value.seq) &&
    value.seq >= 1
  );
}

export function resolveWsOrigin(): string {
  const configured = process.env.NEXT_PUBLIC_WS_ORIGIN?.trim();
  if (configured) {
    const parsed = new URL(configured);
    const wsProtocol =
      parsed.protocol === "https:" || parsed.protocol === "wss:"
        ? "wss:"
        : "ws:";
    return `${wsProtocol}//${parsed.host}`;
  }
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}`;
}

function defaultUrlBuilder(matchId: string, since: number): string {
  if (typeof window === "undefined") {
    throw new Error("defaultUrlBuilder requires a browser window environment");
  }
  const params = new URLSearchParams({
    matchId,
    since: String(since),
  });
  return `${resolveWsOrigin()}/ws?${params.toString()}`;
}

export function computeReconnectDelayMs(
  attempt: number,
  baseMs: number = DEFAULT_BASE_DELAY_MS,
  maxMs: number = DEFAULT_MAX_DELAY_MS,
  rng: () => number = Math.random,
): number {
  const safeAttempt = Math.max(0, Math.floor(attempt));
  const safeBase = Math.max(0, baseMs);
  const safeMax = Math.max(safeBase, maxMs);
  const capped = Math.min(safeMax, safeBase * Math.pow(2, safeAttempt));
  const rawSample = rng();
  const sample = Number.isFinite(rawSample)
    ? Math.min(1, Math.max(0, rawSample))
    : 0;
  return Math.round(capped * (0.5 + 0.5 * sample));
}

export function createMatchSocketClient(
  options: MatchSocketOptions,
): MatchSocketClient {
  const {
    matchId,
    initialSeq = 0,
    urlBuilder = defaultUrlBuilder,
    onBall,
    fetchHistory,
    applyBalls,
    stallMs,
    ballStallMs,
    onMessage,
    onStateChange,
    onGap,
    baseReconnectDelayMs = DEFAULT_BASE_DELAY_MS,
    maxReconnectDelayMs = DEFAULT_MAX_DELAY_MS,
    maxReconnectAttempts = Number.POSITIVE_INFINITY,
    rng = Math.random,
    WebSocketImpl = WebSocket,
  } = options;

  let lastSeq =
    Number.isSafeInteger(initialSeq) && initialSeq >= 0 ? initialSeq : 0;
  let state: MatchSocketState = "connecting";
  let socket: WebSocket | undefined;
  let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  let stallTimer: ReturnType<typeof setTimeout> | undefined;
  let ballStallTimer: ReturnType<typeof setTimeout> | undefined;
  let reconnectAttempt = 0;
  let connectionGeneration = 0;
  let closed = false;

  const hasStallWatchdog =
    typeof stallMs === "number" && Number.isFinite(stallMs) && stallMs > 0;

  const setState = (next: MatchSocketState) => {
    if (state === next) return;
    state = next;
    onStateChange?.(next);
  };

  const clearReconnectTimer = () => {
    if (reconnectTimer !== undefined) {
      globalThis.clearTimeout(reconnectTimer);
      reconnectTimer = undefined;
    }
  };

  const clearStallTimer = () => {
    if (stallTimer !== undefined) {
      globalThis.clearTimeout(stallTimer);
      stallTimer = undefined;
    }
  };

  const armStallTimer = () => {
    if (!hasStallWatchdog || closed) return;
    clearStallTimer();
    stallTimer = globalThis.setTimeout(() => {
      stallTimer = undefined;
      if (closed) return;
      detachAndCloseSocket("Socket stalled");
      scheduleReconnect();
    }, stallMs);
  };

  const clearBallStallTimer = () => {
    if (ballStallTimer !== undefined) {
      globalThis.clearTimeout(ballStallTimer);
      ballStallTimer = undefined;
    }
  };

  const armBallStallTimer = () => {
    if (
      !ballStallMs ||
      !Number.isFinite(ballStallMs) ||
      ballStallMs <= 0 ||
      closed
    )
      return;
    clearBallStallTimer();
    ballStallTimer = globalThis.setTimeout(() => {
      ballStallTimer = undefined;
      detachAndCloseSocket("Delivery feed stalled");
      scheduleReconnect();
    }, ballStallMs);
  };

  const detachAndCloseSocket = (reason: string) => {
    clearStallTimer();
    clearBallStallTimer();
    if (!socket) return;
    const current = socket;
    socket = undefined;
    current.onopen = null;
    current.onmessage = null;
    current.onerror = null;
    current.onclose = null;
    if (
      current.readyState === WebSocketImpl.CONNECTING ||
      current.readyState === WebSocketImpl.OPEN
    ) {
      current.close(1000, reason);
    }
  };

  const scheduleReconnect = () => {
    if (closed || reconnectTimer !== undefined) return;
    if (reconnectAttempt >= maxReconnectAttempts) {
      setState("closed");
      return;
    }

    const delayMs = computeReconnectDelayMs(
      reconnectAttempt,
      baseReconnectDelayMs,
      maxReconnectDelayMs,
      rng,
    );
    reconnectAttempt += 1;
    setState("reconnecting");

    reconnectTimer = globalThis.setTimeout(() => {
      reconnectTimer = undefined;
      if (!closed) {
        connect();
      }
    }, delayMs);
  };

  const matchesRoom = (ball: BallMessage): boolean => {
    return ball.matchId === undefined || ball.matchId === matchId;
  };

  const validateReplayBatch = (
    raw: unknown,
    startAfterSeq: number,
  ): BallMessage[] | null => {
    if (!Array.isArray(raw)) return null;
    const batch: BallMessage[] = [];
    for (let i = 0; i < raw.length; i += 1) {
      const item: unknown = raw[i];
      if (!isBallMessage(item)) return null;
      if (!matchesRoom(item)) return null;
      if (item.seq !== startAfterSeq + 1 + i) return null;
      batch.push(item);
    }
    return batch;
  };

  const openSocket = (generation: number) => {
    if (closed || generation !== connectionGeneration) return;

    let currentSocket: WebSocket;
    try {
      currentSocket = new WebSocketImpl(urlBuilder(matchId, lastSeq));
    } catch {
      scheduleReconnect();
      return;
    }

    socket = currentSocket;
    armStallTimer();

    currentSocket.onopen = () => {
      if (
        closed ||
        socket !== currentSocket ||
        generation !== connectionGeneration
      ) {
        return;
      }
      setState("connected");
      armStallTimer();
      armBallStallTimer();
    };

    currentSocket.onmessage = (event) => {
      if (
        closed ||
        socket !== currentSocket ||
        generation !== connectionGeneration
      ) {
        return;
      }
      if (typeof event.data !== "string") return;

      let payload: unknown;
      try {
        payload = JSON.parse(event.data);
      } catch {
        return;
      }

      if (!isRecord(payload)) return;

      reconnectAttempt = 0;
      armStallTimer();

      if (isBallMessage(payload)) {
        if (!matchesRoom(payload)) {
          return;
        }
        if (payload.seq <= lastSeq) {
          return;
        }
        if (payload.seq > lastSeq + 1) {
          if (onGap) {
            onGap(lastSeq + 1, payload.seq);
          } else {
            detachAndCloseSocket("Sequence gap detected");
            scheduleReconnect();
          }
          return;
        }
        if (applyBalls) {
          const accepted = applyBalls([payload], false);
          if (!accepted) {
            detachAndCloseSocket("Ball rejected");
            scheduleReconnect();
            return;
          }
        }
        lastSeq = payload.seq;
        armBallStallTimer();
        onBall?.(payload);
        return;
      }

      onMessage?.(payload);
    };

    currentSocket.onerror = () => {
      if (
        closed ||
        socket !== currentSocket ||
        generation !== connectionGeneration
      ) {
        return;
      }
      detachAndCloseSocket("Socket error");
      scheduleReconnect();
    };

    currentSocket.onclose = () => {
      if (
        closed ||
        socket !== currentSocket ||
        generation !== connectionGeneration
      ) {
        return;
      }
      clearStallTimer();
      clearBallStallTimer();
      socket = undefined;
      scheduleReconnect();
    };
  };

  const connect = () => {
    if (closed) return;
    connectionGeneration += 1;
    const generation = connectionGeneration;

    clearReconnectTimer();
    detachAndCloseSocket("Reconnecting");

    setState(reconnectAttempt > 0 ? "reconnecting" : "connecting");

    if (!fetchHistory) {
      openSocket(generation);
      return;
    }

    setState("catching_up");
    const since = lastSeq;
    void fetchHistory(since)
      .then((history) => {
        if (closed || generation !== connectionGeneration) return;
        const batch = validateReplayBatch(history, since);
        if (batch === null) {
          scheduleReconnect();
          return;
        }
        if (batch.length > 0) {
          if (applyBalls) {
            const accepted = applyBalls(batch, true);
            if (!accepted) {
              scheduleReconnect();
              return;
            }
          }
          const lastReplayBall = batch[batch.length - 1];
          if (lastReplayBall) {
            lastSeq = lastReplayBall.seq;
          }
          if (onBall) {
            for (const ball of batch) {
              onBall(ball);
            }
          }
        }
        openSocket(generation);
      })
      .catch(() => {
        if (closed || generation !== connectionGeneration) return;
        scheduleReconnect();
      });
  };

  connect();

  return {
    getState() {
      return state;
    },
    getLastSeq() {
      return lastSeq;
    },
    reconnect() {
      if (closed) return;
      reconnectAttempt = 0;
      connect();
    },
    close() {
      if (closed) return;
      closed = true;
      connectionGeneration += 1;
      clearReconnectTimer();
      detachAndCloseSocket("Client closed");
      setState("closed");
    },
  };
}
