"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ChatApiError,
  MAX_CHAT_MESSAGE_LENGTH,
  sendChatMessage,
  type ChatMessageDto,
} from "../lib/chat-client";
import { playCricketSound } from "../lib/cricket-fx";
import { emitCommentaryTagline } from "./commentary-toast";
import { useAuth } from "./auth-provider";

export interface ChatPanelProps {
  matchId: string;
  messages: ChatMessageDto[];
  loading: boolean;
  error: string | null;
  currentUserId: string | null;
  onRetry: () => void;
  onMessageSent: (message: ChatMessageDto) => void;
}

const TIME_FORMATTER = new Intl.DateTimeFormat(undefined, {
  hour: "2-digit",
  minute: "2-digit",
});

function generateIdempotencyKey(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return `chat-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function formatChatTimestamp(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return TIME_FORMATTER.format(date);
}

function getErrorAlertStyle(status: number | null): {
  containerClass: string;
  title: string;
} {
  if (status === 422) {
    return {
      containerClass:
        "rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-900 dark:border-rose-400/50 dark:bg-rose-500/15 dark:text-rose-100",
      title: "Message blocked by moderation",
    };
  }
  if (status === 429) {
    return {
      containerClass:
        "rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-400/50 dark:bg-amber-500/15 dark:text-amber-100",
      title: "Rate limit reached",
    };
  }
  if (status === 503) {
    return {
      containerClass:
        "rounded-xl border border-sky-300 bg-sky-50 px-4 py-3 text-sm text-sky-900 dark:border-sky-400/40 dark:bg-sky-500/10 dark:text-sky-100",
      title: "Moderation temporarily unavailable",
    };
  }
  return {
    containerClass:
      "rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-900 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-100",
    title: "Could not send message",
  };
}

function ChatSkeleton() {
  return (
    <div
      className="mt-4 space-y-3"
      aria-busy="true"
      aria-label="Loading chat messages"
    >
      <div className="h-14 animate-pulse rounded-xl bg-[var(--bg-subtle)]" />
      <div className="h-16 animate-pulse rounded-xl bg-[var(--bg-subtle)]" />
      <div className="h-14 animate-pulse rounded-xl bg-[var(--bg-subtle)]" />
    </div>
  );
}

export function ChatPanel({
  matchId,
  messages,
  loading,
  error,
  currentUserId,
  onRetry,
  onMessageSent,
}: ChatPanelProps) {
  const { user, token, loading: authLoading } = useAuth();
  const [draft, setDraft] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sendErrorStatus, setSendErrorStatus] = useState<number | null>(null);

  const listContainerRef = useRef<HTMLDivElement | null>(null);
  const shouldScrollToBottomRef = useRef(true);
  const draftIdempotencyRef = useRef<{ text: string; key: string } | null>(
    null,
  );

  useEffect(() => {
    const container = listContainerRef.current;
    if (!container || !shouldScrollToBottomRef.current) {
      return;
    }
    container.scrollTop = container.scrollHeight;
  }, [messages.length]);

  const handleListScroll = () => {
    const container = listContainerRef.current;
    if (!container) return;
    const distanceFromBottom =
      container.scrollHeight - container.scrollTop - container.clientHeight;
    shouldScrollToBottomRef.current = distanceFromBottom < 80;
  };

  const trimmedDraft = draft.trim();
  const charsRemaining = MAX_CHAT_MESSAGE_LENGTH - draft.length;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!token || submitting || trimmedDraft.length === 0) {
      return;
    }

    playCricketSound("click");
    emitCommentaryTagline("chat");
    setSubmitting(true);
    setSendError(null);
    setSendErrorStatus(null);

    const current = draftIdempotencyRef.current;
    const idempotencyKey =
      current !== null && current.text === trimmedDraft
        ? current.key
        : generateIdempotencyKey();
    draftIdempotencyRef.current = { text: trimmedDraft, key: idempotencyKey };

    try {
      const saved = await sendChatMessage(
        matchId,
        token,
        trimmedDraft,
        idempotencyKey,
      );
      // Clear draft and key only after server confirms 201 persistence + moderation approval.
      draftIdempotencyRef.current = null;
      setDraft("");
      shouldScrollToBottomRef.current = true;
      onMessageSent(saved);
    } catch (err: unknown) {
      // Preserve draft text and idempotency key so retries of the same trimmed draft are idempotent.
      if (err instanceof ChatApiError) {
        setSendErrorStatus(err.status);
        setSendError(err.message);
      } else {
        setSendErrorStatus(null);
        setSendError("Unable to send message. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const errorAlertStyle = getErrorAlertStyle(sendErrorStatus);

  return (
    <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Fan chat
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Live match banter · AI-moderated
          </p>
        </div>
        <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 tabular-nums dark:border-emerald-400/30 dark:bg-emerald-400/10 dark:text-emerald-300">
          {messages.length} {messages.length === 1 ? "message" : "messages"}
        </span>
      </div>

      {loading && messages.length === 0 ? (
        <ChatSkeleton />
      ) : error && messages.length === 0 ? (
        <div
          className="mt-4 rounded-xl border border-rose-300 bg-rose-50 p-4 dark:border-rose-500/40 dark:bg-rose-500/10"
          role="alert"
        >
          <p className="text-sm font-medium text-rose-900 dark:text-rose-100">
            Unable to load chat messages
          </p>
          <p className="mt-1 text-xs text-rose-800/90 dark:text-rose-200/90">
            {error}
          </p>
          <button
            type="button"
            onClick={onRetry}
            className="mt-3 inline-flex min-h-[44px] items-center justify-center rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 dark:bg-emerald-400 dark:text-slate-950 dark:hover:bg-emerald-300 dark:focus-visible:outline-emerald-400"
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          {error && (
            <div
              className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-900 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-100"
              role="alert"
            >
              <span>{error}</span>
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-rose-300 bg-rose-100 px-3 text-xs font-semibold text-rose-900 transition-colors hover:bg-rose-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 dark:border-rose-300/40 dark:bg-rose-500/20 dark:text-rose-50 dark:hover:bg-rose-500/30 dark:focus-visible:outline-emerald-400"
              >
                Retry
              </button>
            </div>
          )}

          {messages.length === 0 ? (
            <div className="mt-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-6 text-center">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                No messages yet. Start the match banter!
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Approved messages appear here in real time for this match.
              </p>
            </div>
          ) : (
            <div
              ref={listContainerRef}
              onScroll={handleListScroll}
              role="log"
              aria-live="polite"
              aria-label="Approved fan chat messages"
              className="mt-4 max-h-[380px] space-y-2.5 overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3"
            >
              {messages.map((message) => {
                const isOwn =
                  currentUserId !== null && message.userId === currentUserId;
                const formattedTime = formatChatTimestamp(message.createdAt);

                return (
                  <article
                    key={message.id}
                    className={
                      isOwn
                        ? "rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 dark:border-emerald-400/30 dark:bg-emerald-400/10"
                        : "rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5"
                    }
                  >
                    <header className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={
                            isOwn
                              ? "text-xs font-semibold text-emerald-800 dark:text-emerald-200"
                              : "text-xs font-semibold text-[var(--text-secondary)]"
                          }
                        >
                          {message.userName}
                        </span>
                        {isOwn && (
                          <span className="rounded-full border border-emerald-300 bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-800 dark:border-emerald-400/40 dark:bg-emerald-400/20 dark:text-emerald-200">
                            You
                          </span>
                        )}
                      </div>
                      {formattedTime && (
                        <time
                          dateTime={message.createdAt}
                          className="text-[11px] text-[var(--text-muted)] tabular-nums"
                        >
                          {formattedTime}
                        </time>
                      )}
                    </header>
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-[var(--text-primary)]">
                      {message.text}
                    </p>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      <div className="mt-4 border-t border-[var(--border-subtle)] pt-4">
        {authLoading ? (
          <div
            className="h-12 animate-pulse rounded-xl bg-[var(--bg-subtle)]"
            aria-busy="true"
            aria-label="Checking login status"
          />
        ) : !user || !token ? (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4 sm:flex sm:items-center sm:justify-between sm:gap-4">
            <p className="text-sm text-[var(--text-secondary)]">
              Join the conversation with other fans watching this match.
            </p>
            <Link
              href="/login"
              className="mt-3 inline-flex min-h-[44px] w-full shrink-0 items-center justify-center rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 dark:bg-emerald-400 dark:text-slate-950 dark:hover:bg-emerald-300 dark:focus-visible:outline-emerald-400 sm:mt-0 sm:w-auto"
            >
              Log in to join fan chat
            </Link>
          </div>
        ) : (
          <form
            onSubmit={(event) => {
              void handleSubmit(event);
            }}
            className="space-y-3"
            noValidate
          >
            {sendError && (
              <div
                id="chat-send-error"
                role="alert"
                className={errorAlertStyle.containerClass}
              >
                <p className="font-semibold">{errorAlertStyle.title}</p>
                <p className="mt-0.5 text-xs opacity-90">{sendError}</p>
              </div>
            )}

            <div>
              <label htmlFor="fan-chat-input" className="sr-only">
                Chat message
              </label>
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-stretch">
                <input
                  id="fan-chat-input"
                  type="text"
                  value={draft}
                  onChange={(event) => {
                    const nextValue = event.target.value;
                    setDraft(nextValue);
                    if (
                      draftIdempotencyRef.current !== null &&
                      draftIdempotencyRef.current.text !== nextValue.trim()
                    ) {
                      draftIdempotencyRef.current = null;
                    }
                  }}
                  maxLength={MAX_CHAT_MESSAGE_LENGTH}
                  placeholder="Share your take on the match…"
                  autoComplete="off"
                  disabled={submitting}
                  aria-invalid={sendError !== null}
                  aria-describedby={
                    sendError
                      ? "chat-composer-hint chat-send-error"
                      : "chat-composer-hint"
                  }
                  className="min-h-[44px] flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/30"
                />
                <button
                  type="submit"
                  disabled={submitting || trimmedDraft.length === 0}
                  className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg bg-emerald-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 dark:bg-emerald-400 dark:text-slate-950 dark:hover:bg-emerald-300 dark:focus-visible:outline-emerald-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-400"
                >
                  {submitting ? "Sending…" : "Send"}
                </button>
              </div>
            </div>

            <div
              id="chat-composer-hint"
              className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]"
            >
              <span>Max 5 messages per 10s · AI-moderated</span>
              <span
                className={
                  charsRemaining <= 20
                    ? "font-medium text-amber-600 tabular-nums dark:text-amber-300"
                    : "tabular-nums"
                }
              >
                {draft.length}/{MAX_CHAT_MESSAGE_LENGTH}
              </span>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
