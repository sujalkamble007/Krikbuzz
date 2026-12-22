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
  onerror: (() => void) | null;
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
}

interface AskTranscriptEntry {
  id: string;
  question: string;
  answer: string;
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

function formatTimestamp(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return TIME_FORMATTER.format(date);
}

export function AskPanel({ matchId }: AskPanelProps) {
  const [question, setQuestion] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [listening, setListening] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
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
      recognitionRef.current?.abort();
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

  const entries = entriesState.matchId === matchId ? entriesState.items : [];
  const trimmedQuestion = question.trim();
  const charsRemaining = MAX_ASK_QUESTION_LENGTH - question.length;

  const submitQuestion = async (rawQuestion: string) => {
    const cleaned = rawQuestion.trim();
    if (submitting || cleaned.length === 0) {
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setSubmitting(true);
    setError(null);
    setQuestion(cleaned);

    try {
      const response = await askMatch(matchId, cleaned, controller.signal);
      if (controller.signal.aborted) {
        return;
      }

      entryCounterRef.current += 1;
      const newEntry: AskTranscriptEntry = {
        id: `${matchId}-${entryCounterRef.current}`,
        question: cleaned,
        answer: response.answer,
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

  const handleToggleVoiceInput = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const RecognitionCtor = getSpeechRecognitionConstructor();
    if (!RecognitionCtor || submitting) {
      return;
    }

    setError(null);
    const recognition = new RecognitionCtor();
    recognition.lang = "en-US";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      const transcript =
        event.results[0]?.[0]?.transcript
          ?.trim()
          .slice(0, MAX_ASK_QUESTION_LENGTH) ?? "";
      if (transcript.length > 0) {
        setQuestion(transcript);
        void submitQuestion(transcript);
      }
    };

    recognition.onerror = () => {
      setListening(false);
      recognitionRef.current = null;
    };

    recognition.onend = () => {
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
    }
  };

  const handleSpeakAnswer = (entryId: string, text: string) => {
    if (!canSpeak) {
      return;
    }

    try {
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
    }
  };

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div>
          <h2 className="text-base font-semibold text-slate-100">
            Ask the Match
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            Answers come strictly from recorded match data. Unsupported
            questions are refused.
          </p>
        </div>
        <span className="inline-flex items-center rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-xs font-semibold text-emerald-300 tabular-nums">
          {entries.length} {entries.length === 1 ? "answer" : "answers"}
        </span>
      </div>

      <div className="mt-4">
        <p className="text-xs font-medium text-slate-300">Quick questions</p>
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
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-700 bg-slate-950/70 px-3.5 text-left text-xs font-medium text-slate-200 transition-colors hover:border-emerald-400/50 hover:bg-emerald-400/10 hover:text-emerald-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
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
            className="text-xs font-medium text-slate-300"
          >
            Ask a question about this match
          </label>
          <span
            id="ask-char-counter"
            className={
              charsRemaining <= 25
                ? "text-xs font-medium text-amber-300 tabular-nums"
                : "text-xs text-slate-400 tabular-nums"
            }
          >
            {charsRemaining} left
          </span>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row">
          <div className="flex flex-1 gap-2">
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
                }
              }}
              placeholder="e.g., Who hit the most boundaries?"
              aria-describedby={
                error ? "ask-char-counter ask-error-banner" : "ask-char-counter"
              }
              autoComplete="off"
              className="min-h-[44px] w-full flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
            />
            {canRecognizeSpeech && (
              <button
                type="button"
                disabled={submitting}
                onClick={handleToggleVoiceInput}
                aria-label={
                  listening ? "Stop voice input" : "Ask with voice input"
                }
                aria-pressed={listening}
                title={listening ? "Listening… tap to stop" : "Voice question"}
                className={
                  listening
                    ? "inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl border border-rose-400/60 bg-rose-500/20 text-rose-200 transition-colors hover:bg-rose-500/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
                    : "inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl border border-slate-700 bg-slate-950 text-slate-200 transition-colors hover:border-emerald-400/50 hover:bg-emerald-400/10 hover:text-emerald-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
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
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-400 px-5 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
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

      {error && (
        <div
          id="ask-error-banner"
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-100"
        >
          <p className="min-w-0 flex-1 break-words">{error}</p>
          <button
            type="button"
            disabled={submitting || trimmedQuestion.length === 0}
            onClick={handleRetry}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg border border-rose-300/40 bg-rose-500/20 px-4 text-xs font-semibold text-rose-50 transition-colors hover:bg-rose-500/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Retry
          </button>
        </div>
      )}

      {submitting && (
        <div
          className="mt-4 rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3 text-sm text-slate-300"
          role="status"
          aria-live="polite"
        >
          Checking recorded match stats…
        </div>
      )}

      <div className="mt-5">
        {entries.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-6 text-center">
            <p className="text-sm font-medium text-slate-200">
              No questions asked yet
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Pick a quick question above or type your own to get verified match
              stats.
            </p>
          </div>
        ) : (
          <div
            className="space-y-3"
            role="log"
            aria-label="Ask the Match conversation"
          >
            {entries.map((entry) => {
              const formattedTime = formatTimestamp(entry.createdAt);
              return (
                <article
                  key={entry.id}
                  className="rounded-xl border border-slate-800 bg-slate-950/60 p-4"
                >
                  <header className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-emerald-300">
                      Question
                    </p>
                    {formattedTime && (
                      <time
                        dateTime={entry.createdAt}
                        className="text-[11px] text-slate-400 tabular-nums"
                      >
                        {formattedTime}
                      </time>
                    )}
                  </header>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm font-medium text-slate-100">
                    {entry.question}
                  </p>
                  <div className="mt-3 border-t border-slate-800/80 pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                        Verified answer
                      </p>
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
                          className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 text-xs font-medium text-slate-200 transition-colors hover:border-emerald-400/50 hover:text-emerald-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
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
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-200">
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
