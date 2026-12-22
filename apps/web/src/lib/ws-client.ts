export type MatchSocketState =
  "connecting" | "connected" | "reconnecting" | "closed";

export interface BallMessage {
  type: "ball";
  seq: number;
  [key: string]: unknown;
}

export interface MatchSocketOptions {
  matchId: string;
  initialSeq?: number;
  urlBuilder?: (matchId: string, since: number) => string;
  onBall: (ball: BallMessage) => void;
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
  let reconnectAttempt = 0;
  let closed = false;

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

  const detachAndCloseSocket = (reason: string) => {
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

  const connect = () => {
    if (closed) return;
    clearReconnectTimer();
    detachAndCloseSocket("Reconnecting");

    setState(reconnectAttempt > 0 ? "reconnecting" : "connecting");

    let currentSocket: WebSocket;
    try {
      currentSocket = new WebSocketImpl(urlBuilder(matchId, lastSeq));
    } catch {
      scheduleReconnect();
      return;
    }

    socket = currentSocket;

    currentSocket.onopen = () => {
      if (closed || socket !== currentSocket) return;
      reconnectAttempt = 0;
      setState("connected");
    };

    currentSocket.onmessage = (event) => {
      if (closed || socket !== currentSocket) return;
      if (typeof event.data !== "string") return;

      let payload: unknown;
      try {
        payload = JSON.parse(event.data);
      } catch {
        return;
      }

      if (!isRecord(payload)) return;

      if (isBallMessage(payload)) {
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
        lastSeq = payload.seq;
        onBall(payload);
        return;
      }

      onMessage?.(payload);
    };

    currentSocket.onerror = () => {
      if (closed || socket !== currentSocket) return;
      detachAndCloseSocket("Socket error");
      scheduleReconnect();
    };

    currentSocket.onclose = () => {
      if (closed || socket !== currentSocket) return;
      socket = undefined;
      scheduleReconnect();
    };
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
      clearReconnectTimer();
      detachAndCloseSocket("Client closed");
      setState("closed");
    },
  };
}
