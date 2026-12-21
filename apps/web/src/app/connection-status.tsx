"use client";

import { useEffect, useState } from "react";

type ProbeState = "checking" | "ready" | "unavailable";

const PROBE_TIMEOUT_MS = 5000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isValidBallMessage(payload: unknown): boolean {
  return (
    isRecord(payload) &&
    payload.type === "ball" &&
    typeof payload.seq === "number" &&
    Number.isSafeInteger(payload.seq) &&
    payload.seq >= 1
  );
}

function getWebSocketProbeUrl(): string {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}/ws?matchId=demo&since=0`;
}

function StatusRow({ label, state }: { label: string; state: ProbeState }) {
  const text =
    state === "checking"
      ? "Connecting…"
      : state === "ready"
        ? "Connected"
        : "Unavailable";

  const dotClass =
    state === "checking"
      ? "bg-amber-400"
      : state === "ready"
        ? "bg-emerald-400"
        : "bg-rose-400";

  const textClass =
    state === "checking"
      ? "text-amber-300"
      : state === "ready"
        ? "text-emerald-300"
        : "text-rose-300";

  return (
    <li className="flex items-center justify-between gap-3 py-2.5 text-sm sm:text-base">
      <span className="font-medium text-slate-200">{label}</span>
      <span
        className={`inline-flex items-center gap-2 font-medium ${textClass}`}
      >
        <span
          className={`h-2.5 w-2.5 shrink-0 rounded-full ${dotClass}`}
          aria-hidden="true"
        />
        <span>{text}</span>
      </span>
    </li>
  );
}

export function ConnectionStatus() {
  const [apiStatus, setApiStatus] = useState<ProbeState>("checking");
  const [wsStatus, setWsStatus] = useState<ProbeState>("checking");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;

    const controller = new AbortController();
    const apiTimeout = window.setTimeout(
      () => controller.abort(),
      PROBE_TIMEOUT_MS,
    );

    void fetch("/api/health", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Health unavailable");
        const body: unknown = await response.json();
        if (!isRecord(body) || body.status !== "ok") {
          throw new Error("Unexpected health response");
        }
        if (!cancelled) setApiStatus("ready");
      })
      .catch(() => {
        if (!cancelled) setApiStatus("unavailable");
      })
      .finally(() => {
        window.clearTimeout(apiTimeout);
      });

    let settled = false;
    let socket: WebSocket | undefined;
    const wsTimeout = window.setTimeout(
      () => finishWs("unavailable"),
      PROBE_TIMEOUT_MS,
    );

    const cleanupSocket = () => {
      window.clearTimeout(wsTimeout);
      if (!socket) return;
      socket.onopen = null;
      socket.onmessage = null;
      socket.onerror = null;
      socket.onclose = null;
      if (
        socket.readyState === WebSocket.CONNECTING ||
        socket.readyState === WebSocket.OPEN
      ) {
        socket.close(1000, "Probe complete");
      }
      socket = undefined;
    };

    const finishWs = (next: Exclude<ProbeState, "checking">) => {
      if (settled) return;
      settled = true;
      cleanupSocket();
      if (!cancelled) setWsStatus(next);
    };

    try {
      socket = new WebSocket(getWebSocketProbeUrl());
      socket.onopen = () => {
        finishWs("ready");
      };
      socket.onmessage = (event) => {
        if (typeof event.data !== "string") return;
        try {
          const payload: unknown = JSON.parse(event.data);
          if (isValidBallMessage(payload)) {
            finishWs("ready");
          }
        } catch {
          // Ignore malformed payloads while waiting for open/valid ball frame.
        }
      };
      socket.onerror = () => finishWs("unavailable");
      socket.onclose = () => finishWs("unavailable");
    } catch {
      finishWs("unavailable");
    }

    return () => {
      cancelled = true;
      window.clearTimeout(apiTimeout);
      controller.abort();
      cleanupSocket();
    };
  }, [attempt]);

  const isChecking = apiStatus === "checking" || wsStatus === "checking";
  const hasFailure = apiStatus === "unavailable" || wsStatus === "unavailable";

  const summary = isChecking
    ? "Checking API and WebSocket connectivity…"
    : hasFailure
      ? `Service check failed. API: ${apiStatus}. WebSocket: ${wsStatus}.`
      : "API and WebSocket connected.";

  const handleRetry = () => {
    setApiStatus("checking");
    setWsStatus("checking");
    setAttempt((value) => value + 1);
  };

  return (
    <section className="mt-8 rounded-2xl border border-slate-800 bg-slate-900/90 p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-medium text-slate-300">Service status</h2>
        {hasFailure && !isChecking && (
          <button
            type="button"
            className="rounded-lg bg-emerald-400 px-3.5 py-1.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
            onClick={handleRetry}
          >
            Retry
          </button>
        )}
      </div>

      <ul className="mt-3 divide-y divide-slate-800" aria-busy={isChecking}>
        <StatusRow label="HTTP API" state={apiStatus} />
        <StatusRow label="WebSocket" state={wsStatus} />
      </ul>

      <p
        className="sr-only"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {summary}
      </p>
    </section>
  );
}
