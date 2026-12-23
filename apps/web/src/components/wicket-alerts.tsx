"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useAuth } from "./auth-provider";
import {
  hasWicketSubscription,
  subscribeWicketAlerts,
  supportsPush,
  unsubscribeWicketAlerts,
} from "../lib/push-client";

const subscribe = () => () => {};

export function WicketAlerts() {
  const { user, token } = useAuth();
  const supported = useSyncExternalStore(subscribe, supportsPush, () => false);
  const [owner, setOwner] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tokenRef = useRef(token);
  useEffect(() => {
    tokenRef.current = token;
  }, [token]);
  const userId = user?.id;
  const enabled = owner !== null && owner === userId;

  useEffect(() => {
    if (!supported || !userId) return;
    let cancelled = false;
    void hasWicketSubscription(userId).then((registered) => {
      if (!cancelled) setOwner(registered ? userId : null);
    });
    return () => {
      cancelled = true;
    };
  }, [supported, userId]);

  if (!supported || !user || user.role !== "fan" || !token) return null;

  const toggle = async () => {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      if (enabled) {
        await unsubscribeWicketAlerts(token);
        setOwner(null);
      } else {
        await subscribeWicketAlerts(token, user.id);
        if (tokenRef.current !== token) {
          await unsubscribeWicketAlerts(token);
          return;
        }
        setOwner(user.id);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to update wicket alerts.",
      );
    } finally {
      setPending(false);
    }
  };

  return (
    <div>
      <button
        type="button"
        aria-pressed={enabled}
        aria-label="Background wicket alerts"
        disabled={pending}
        onClick={() => void toggle()}
        className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-[var(--text-secondary)] hover:underline aria-pressed:text-teal-700 dark:aria-pressed:text-teal-300 disabled:opacity-50"
      >
        <svg
          className="h-4 w-4"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {pending
          ? "Updating alerts…"
          : enabled
            ? "Wicket alerts on"
            : "Wicket alerts"}
      </button>
      {error && (
        <p
          role="alert"
          className="max-w-64 text-xs text-rose-700 dark:text-rose-200"
        >
          {error}
        </p>
      )}
    </div>
  );
}
