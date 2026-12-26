"use client";

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import {
  AskApiError,
  MAX_ASK_QUESTION_LENGTH,
  askMatch,
} from "../lib/ask-client";
import { playCricketSound } from "../lib/cricket-fx";
import { emitCommentaryTagline } from "./commentary-toast";

interface BrowserSpeechRecognitionAlternative {
  readonly transcript: string;
}

interface BrowserSpeechRecognitionResult {
  readonly 0: BrowserSpeechRecognitionAlternative;
  readonly length: number;
}

interface BrowserSpeechRecognitionResultList {
  readonly 0: BrowserSpeechRecognitionResult;
  readonly length: number;
}

interface BrowserSpeechRecognitionEvent {
  readonly results: BrowserSpeechRecognitionResultList;
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type BrowserSpeechRecognitionConstructor = new () => BrowserSpeechRecognition;

type SpeechWindow = Window & {
  SpeechRecognition?: BrowserSpeechRecognitionConstructor;
  webkitSpeechRecognition?: BrowserSpeechRecognitionConstructor;
};

const NOOP_SUBSCRIBE = () => () => {};

function getSpeechRecognitionConstructor(): BrowserSpeechRecognitionConstructor | null {
  if (typeof window === "undefined") {
    return null;
  }
  const speechWindow = window as SpeechWindow;
  return (
    speechWindow.SpeechRecognition ??
    speechWindow.webkitSpeechRecognition ??
    null
  );
}

function getSpeechRecognitionSupported(): boolean {
  return getSpeechRecognitionConstructor() !== null;
}

function getSpeechSynthesisSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export interface AskPanelProps {
  matchId: string;
  active?: boolean;
}

interface AskTranscriptEntry {
  id: string;
  question: string;
  answer: string;
  source?: "ai" | "db_grounded";
  createdAt: string;
}

const SUGGESTED_QUESTIONS: readonly string[] = [
  "Who is the top scorer?",
  "What is the current score?",
  "How many sixes so far?",
  "Who is the best bowler?",
  "What is the last wicket?",
  "What is the run rate?",
];

const TIME_FORMATTER = new Intl.DateTimeFormat(undefined, {
  hour: "2-digit",
  minute: "2-digit",
});

const QUOTA_TIME_FORMATTER = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

function formatTimestamp(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return TIME_FORMATTER.format(date);
}

export function AskPanel({ matchId, active = true }: AskPanelProps) {
  const [question, setQuestion] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [listening, setListening] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [quotaRetryAt, setQuotaRetryAt] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [entriesState, setEntriesState] = useState<{
    matchId: string;
    items: AskTranscriptEntry[];
  }>({ matchId, items: [] });

  const canRecognizeSpeech = useSyncExternalStore(
    NOOP_SUBSCRIBE,
    getSpeechRecognitionSupported,
    () => false,
  );
  const canSpeak = useSyncExternalStore(
    NOOP_SUBSCRIBE,
    getSpeechSynthesisSupported,
    () => false,
  );

  const abortRef = useRef<AbortController | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const entryCounterRef = useRef(0);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (recognitionRef.current) {
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.abort();
      }
      recognitionRef.current = null;
      try {
        if (typeof window !== "undefined" && "speechSynthesis" in window) {
          window.speechSynthesis.cancel();
        }
      } catch {
        // Ignore speech synthesis cleanup errors in restricted browsers.
      }
    };
  }, [matchId]);

  useEffect(() => {
    if (!active) {
      if (recognitionRef.current) {
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.abort();
        recognitionRef.current = null;
      }
      if (canSpeak) window.speechSynthesis.cancel();
      const resetTimer = window.setTimeout(() => {
        setListening(false);
        setSpeakingId(null);
      }, 0);
      return () => window.clearTimeout(resetTimer);
    }
  }, [active, canSpeak]);

  const entries = entriesState.matchId === matchId ? entriesState.items : [];
  const trimmedQuestion = question.trim();
  const charsRemaining = MAX_ASK_QUESTION_LENGTH - question.length;

  const submitQuestion = async (
    rawQuestion: string,
    mode: "ai" | "facts" = "ai",
  ) => {
    const cleaned = rawQuestion.trim();
    if (submitting || cleaned.length === 0) {
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setSubmitting(true);
    setError(null);
    setQuotaRetryAt(null);
    setQuestion(cleaned);

    try {
      const response = await askMatch(
        matchId,
        cleaned,
        mode,
        controller.signal,
      );
      if (controller.signal.aborted) {
        return;
      }

      entryCounterRef.current += 1;
      const newEntry: AskTranscriptEntry = {
        id: `${matchId}-${entryCounterRef.current}`,
        question: cleaned,
        answer: response.answer,
        source: response.source,
        createdAt: new Date().toISOString(),
      };

      setEntriesState((prev) => {
        const current = prev.matchId === matchId ? prev.items : [];
        return {
          matchId,
          items: [newEntry, ...current],
        };
      });
      setQuestion("");
      inputRef.current?.focus();
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      // Preserve draft question on failure so the fan can retry or refine it.
      if (err instanceof AskApiError) {
        setError(err.message);
        setQuotaRetryAt(
          err.code === "AI_QUOTA_EXHAUSTED" || err.status === 503
            ? (err.retryAt ?? null)
            : null,
        );
      } else {
        setError("Unable to get an answer right now. Please try again.");
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      if (!controller.signal.aborted) {
        setSubmitting(false);
      }
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!submitting && trimmedQuestion.length > 0) {
      playCricketSound("shot");
      emitCommentaryTagline("ask");
    }
    void submitQuestion(question);
  };

  const handleSuggestionClick = (suggestion: string) => {
    if (submitting) {
      return;
    }
    setQuestion(suggestion);
    void submitQuestion(suggestion);
  };

  const handleRetry = () => {
    if (trimmedQuestion.length === 0 || submitting) {
      return;
    }
    void submitQuestion(trimmedQuestion);
  };

  const handleFactBased = () => {
    if (trimmedQuestion.length === 0 || submitting) {
      return;
    }
    void submitQuestion(trimmedQuestion, "facts");
  };

  const handleToggleVoiceInput = () => {
    playCricketSound("click");
    emitCommentaryTagline("mic");
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const RecognitionCtor = getSpeechRecognitionConstructor();
    if (!RecognitionCtor || submitting) {
      return;
    }

    setVoiceError(null);
    const recognition = new RecognitionCtor();
    recognition.lang = "en-IN";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      if (recognitionRef.current !== recognition) return;
      const transcript =
        event.results[0]?.[0]?.transcript
          ?.trim()
          .slice(0, MAX_ASK_QUESTION_LENGTH) ?? "";
      if (transcript.length > 0) {
        setQuestion(transcript);
        setError(null);
        inputRef.current?.focus();
      } else {
        setVoiceError("No speech recognized. Try again or type your question.");
      }
    };

    recognition.onerror = (event) => {
      if (recognitionRef.current !== recognition) return;
      setListening(false);
      recognitionRef.current = null;
      if (event.error === "aborted") return;
      setVoiceError(
        event.error === "not-allowed" || event.error === "service-not-allowed"
          ? "Microphone permission is required. You can type your question."
          : event.error === "no-speech"
            ? "No speech recognized. Try again or type your question."
            : "Voice input is unavailable. You can type your question.",
      );
    };

    recognition.onend = () => {
      if (recognitionRef.current !== recognition) return;
      setListening(false);
      recognitionRef.current = null;
    };

    recognitionRef.current = recognition;
    try {
      setListening(true);
      recognition.start();
    } catch {
      setListening(false);
      recognitionRef.current = null;
      setVoiceError("Could not start voice input. You can type your question.");
    }
  };

  const handleSpeakAnswer = (entryId: string, text: string) => {
    if (!canSpeak) {
      return;
    }

    try {
      setVoiceError(null);
      window.speechSynthesis.cancel();
      if (speakingId === entryId) {
        setSpeakingId(null);
        return;
      }

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.onend = () => {
        setSpeakingId((current) => (current === entryId ? null : current));
      };
      utterance.onerror = () => {
        setSpeakingId((current) => (current === entryId ? null : current));
      };
      setSpeakingId(entryId);
      window.speechSynthesis.speak(utterance);
    } catch {
      setSpeakingId(null);
      setVoiceError("Could not read the answer aloud.");
    }
  };

  return (
    <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">
            Ask the Match
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
            Is match ke scores, players ya overs ke baare mein pucho.
          </p>
        </div>
        <span className="text-sm font-semibold text-teal-700 tabular-nums dark:text-teal-300">
          {entries.length} {entries.length === 1 ? "answer" : "answers"}
        </span>
      </div>

      <div className="mt-4">
        <p className="text-xs font-medium text-[var(--text-secondary)]">
          Quick questions
        </p>
        <div
          className="mt-2 flex flex-wrap gap-2"
          role="group"
          aria-label="Suggested match questions"
        >
          {SUGGESTED_QUESTIONS.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              disabled={submitting}
              onClick={() => handleSuggestionClick(suggestion)}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 text-left text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-teal-400 hover:bg-teal-50 hover:text-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:hover:border-teal-400/50 dark:hover:bg-teal-400/10 dark:hover:text-teal-200 dark:focus-visible:outline-teal-400"
            >
              {suggestion}
            </button>
          ))}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="mt-5 space-y-2.5" noValidate>
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="ask-question-input"
            className="text-xs font-medium text-[var(--text-secondary)]"
          >
            Ask a question about this match
          </label>
          <span
            id="ask-char-counter"
            className={
              charsRemaining <= 25
                ? "text-xs font-medium text-amber-600 tabular-nums dark:text-amber-300"
                : "text-xs text-[var(--text-muted)] tabular-nums"
            }
          >
            {charsRemaining} left
          </span>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row">
          <div className="flex min-w-0 flex-1 gap-2">
            <input
              ref={inputRef}
              id="ask-question-input"
              type="text"
              value={question}
              maxLength={MAX_ASK_QUESTION_LENGTH}
              disabled={submitting}
              onChange={(event) => {
                setQuestion(event.target.value);
                if (error) {
                  setError(null);
                  setQuotaRetryAt(null);
                }
              }}
              placeholder="e.g., Who hit the most boundaries?"
              aria-describedby={
                error ? "ask-char-counter ask-error-banner" : "ask-char-counter"
              }
              autoComplete="off"
              className="min-h-[44px] min-w-0 w-full flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-base sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-teal-700 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:focus:border-teal-400 dark:focus-visible:outline-teal-400"
            />
            {canRecognizeSpeech && (
              <button
                type="button"
                disabled={submitting}
                onClick={handleToggleVoiceInput}
                aria-label={
                  listening ? "Stop voice input" : "Dictate a question"
                }
                aria-pressed={listening}
                title={listening ? "Listening… tap to stop" : "Voice question"}
                className={
                  listening
                    ? "inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl border border-rose-400 bg-rose-50 text-rose-700 transition-colors hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:cursor-not-allowed disabled:opacity-50 dark:border-rose-400/60 dark:bg-rose-500/20 dark:text-rose-200 dark:hover:bg-rose-500/30 dark:focus-visible:outline-teal-400"
                    : "inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:border-teal-400 hover:bg-teal-50 hover:text-teal-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:hover:border-teal-400/50 dark:hover:bg-teal-400/10 dark:hover:text-teal-200 dark:focus-visible:outline-teal-400"
                }
              >
                <svg
                  className="h-5 w-5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                  <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                  <line x1="12" x2="12" y1="19" y2="22" />
                </svg>
              </button>
            )}
          </div>
          <button
            type="submit"
            disabled={submitting || trimmedQuestion.length === 0}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-lg bg-[var(--action)] px-5 text-sm font-semibold text-white transition hover:brightness-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:cursor-not-allowed disabled:opacity-50 dark:focus-visible:outline-teal-400"
          >
            {submitting && (
              <svg
                className="h-4 w-4 animate-spin motion-reduce:animate-none"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
              >
                <circle
                  className="opacity-25"
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="4"
                />
                <path
                  className="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
                />
              </svg>
            )}
            <span>{submitting ? "Checking…" : "Ask"}</span>
          </button>
        </div>
      </form>

      {listening && (
        <p role="status" className="mt-2 text-xs text-[var(--text-secondary)]">
          Sun rahe hain… apna sawaal bolo.
        </p>
      )}
      {voiceError && (
        <p
          role="alert"
          className="mt-2 text-xs text-rose-700 dark:text-rose-200"
        >
          {voiceError}
        </p>
      )}

      {error && (
        <div
          id="ask-error-banner"
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-900 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-100"
        >
          <div className="min-w-0 flex-1 break-words">
            {quotaRetryAt ? (
              <>
                <p>
                  Your match is still on—we just need a short breather. Our free
                  AI assistant has reached its usage limit for now. We’ll be
                  ready to answer again at{" "}
                  <time dateTime={quotaRetryAt} className="font-semibold">
                    {QUOTA_TIME_FORMATTER.format(new Date(quotaRetryAt))}
                  </time>
                  .
                </p>
                <p className="mt-1 text-xs opacity-80">
                  Your match data is safe. Come back then and keep the
                  conversation going!
                </p>
              </>
            ) : (
              <p>{error}</p>
            )}
          </div>
          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              disabled={submitting || trimmedQuestion.length === 0}
              onClick={handleRetry}
              className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-rose-300 bg-rose-100 px-4 text-xs font-semibold text-rose-900 transition-colors hover:bg-rose-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:cursor-not-allowed disabled:opacity-50 dark:border-rose-300/40 dark:bg-rose-500/20 dark:text-rose-50 dark:hover:bg-rose-500/30 dark:focus-visible:outline-teal-400"
            >
              Retry
            </button>
            {quotaRetryAt && (
              <button
                type="button"
                disabled={submitting || trimmedQuestion.length === 0}
                onClick={handleFactBased}
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-teal-300 bg-teal-50 px-4 text-xs font-semibold text-teal-900 transition-colors hover:bg-teal-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:cursor-not-allowed disabled:opacity-50 dark:border-teal-300/40 dark:bg-teal-500/20 dark:text-teal-50 dark:hover:bg-teal-500/30 dark:focus-visible:outline-teal-400"
              >
                Fact-Based
              </button>
            )}
          </div>
        </div>
      )}

      {submitting && (
        <div
          className="mt-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 py-3 text-sm text-[var(--text-secondary)]"
          role="status"
          aria-live="polite"
        >
          Match stats check ho rahe hain…
        </div>
      )}

      <div className="mt-5">
        {entries.length === 0 ? (
          <div className="border-t border-[var(--border-subtle)] py-8 text-center">
            <p className="text-sm font-medium text-[var(--text-primary)]">
              Abhi koi sawaal nahi pucha gaya
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Upar se quick question chuno ya apna sawaal type karo — verified
              match stats milenge.
            </p>
          </div>
        ) : (
          <div
            className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]"
            role="log"
            aria-label="Ask the Match conversation"
          >
            {entries.map((entry) => {
              const formattedTime = formatTimestamp(entry.createdAt);
              return (
                <article key={entry.id} className="py-4">
                  <header className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-300">
                      Question
                    </p>
                    {formattedTime && (
                      <time
                        dateTime={entry.createdAt}
                        className="text-[11px] text-[var(--text-muted)] tabular-nums"
                      >
                        {formattedTime}
                      </time>
                    )}
                  </header>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm font-medium text-[var(--text-primary)]">
                    {entry.question}
                  </p>
                  <div className="mt-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                          Verified answer
                        </p>
                        {entry.source === "db_grounded" && (
                          <span className="rounded-full border border-teal-500/35 bg-teal-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-teal-700 dark:border-teal-400/35 dark:text-teal-300">
                            DB-grounded
                          </span>
                        )}
                      </div>
                      {canSpeak && (
                        <button
                          type="button"
                          onClick={() =>
                            handleSpeakAnswer(entry.id, entry.answer)
                          }
                          aria-label={
                            speakingId === entry.id
                              ? "Stop reading answer"
                              : "Listen to answer"
                          }
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-teal-400 hover:text-teal-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 dark:border-slate-700 dark:hover:border-teal-400/50 dark:hover:text-teal-200 dark:focus-visible:outline-teal-400"
                        >
                          <svg
                            className="h-3.5 w-3.5"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                            <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                          </svg>
                          <span>
                            {speakingId === entry.id ? "Stop" : "Listen"}
                          </span>
                        </button>
                      )}
                    </div>
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-[var(--text-primary)]">
                      {entry.answer}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
