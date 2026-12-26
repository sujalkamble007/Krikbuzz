"use client";

import { useEffect, useRef, useState } from "react";

export type CommentaryTaglineKind =
  | "enter"
  | "simulate"
  | "predict"
  | "chat"
  | "ask"
  | "four"
  | "six"
  | "wicket"
  | "mic";

type ToastAccent = "emerald" | "gold" | "crimson";

type ToastItem = {
  id: number;
  kind: CommentaryTaglineKind;
  text: string;
  accent: ToastAccent;
  badge: string;
};

const TOAST_DURATION_MS = 2600;

const TAGLINES: Record<
  CommentaryTaglineKind,
  { accent: ToastAccent; badge: string; lines: readonly [string, ...string[]] }
> = {
  enter: {
    accent: "emerald",
    badge: "LIVE",
    lines: [
      "Twelfthman pe swagat hai — You're in the game.",
      "Pitch ke paas best seat mil gayi. Game on!",
      "Floodlights on hain. Agli ball ke liye ready ho jao!",
    ],
  },
  simulate: {
    accent: "emerald",
    badge: "BALL",
    lines: [
      "CRACK! Seedha middle of the bat!",
      "Bowler daud ke aaya — delivery ready!",
      "Kya sharp turn hai crease pe!",
    ],
  },
  predict: {
    accent: "emerald",
    badge: "PICK",
    lines: [
      "Lock ho gaya! Prediction save kar liya.",
      "Mast call diya hai — dekhte hain kya hota hai!",
      "Ab agli ball pe nazar rakho. Pick sealed!",
    ],
  },
  chat: {
    accent: "emerald",
    badge: "CROWD",
    lines: [
      "Pavilion se zordaar awaaz!",
      "Message seedha stands mein gaya!",
      "Crowd full form mein hai ab!",
    ],
  },
  ask: {
    accent: "gold",
    badge: "AI BOX",
    lines: [
      "Over to commentary box!",
      "Hawk-eye aur match records check ho rahe hain…",
      "Stats desk se jawab aa raha hai!",
    ],
  },
  four: {
    accent: "gold",
    badge: "FOUR",
    lines: [
      "CHAUKA! Bijli ki speed se boundary paar!",
      "Makhan timing — seedha rope tak!",
      "Gap dhoond liya perfection se. FOUR!",
    ],
  },
  six: {
    accent: "gold",
    badge: "SIX",
    lines: [
      "CHHAKKA! Seedha second tier mein!",
      "Launch ho gayi ball — massive maximum!",
      "Middle se lagi aur hawa mein gayi. SIX!",
    ],
  },
  wicket: {
    accent: "crimson",
    badge: "OUT",
    lines: [
      "TIMBER! Stumps ud gaye!",
      "GONE! Bada breakthrough mil gaya!",
      "Umpire ki ungli upar — zabardast wicket!",
    ],
  },
  mic: {
    accent: "gold",
    badge: "MIC",
    lines: [
      "Commentary mic live — ab aap on air ho!",
      "Seedha press box se fans ke liye.",
      "Stadium feed tune ho raha hai!",
    ],
  },
};

const ACCENT_STYLES: Record<
  ToastAccent,
  {
    container: string;
    badge: string;
    dot: string;
  }
> = {
  emerald: {
    container:
      "border-emerald-500/35 bg-white/95 text-slate-900 shadow-[0_14px_34px_-12px_rgba(5,150,105,0.32)] dark:border-emerald-400/35 dark:bg-slate-900/95 dark:text-slate-100 dark:shadow-[0_18px_40px_-14px_rgba(0,0,0,0.75)]",
    badge:
      "bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/30 dark:bg-emerald-400/15 dark:text-emerald-300 dark:ring-emerald-400/30",
    dot: "bg-emerald-500 dark:bg-emerald-400",
  },
  gold: {
    container:
      "border-amber-500/40 bg-white/95 text-slate-900 shadow-[0_14px_34px_-12px_rgba(217,119,6,0.3)] dark:border-amber-400/35 dark:bg-slate-900/95 dark:text-slate-100 dark:shadow-[0_18px_40px_-14px_rgba(0,0,0,0.75)]",
    badge:
      "bg-amber-500/15 text-amber-800 ring-1 ring-amber-500/35 dark:bg-amber-400/15 dark:text-amber-300 dark:ring-amber-400/30",
    dot: "bg-amber-500 dark:bg-amber-400",
  },
  crimson: {
    container:
      "border-rose-500/40 bg-white/95 text-slate-900 shadow-[0_14px_34px_-12px_rgba(225,29,72,0.32)] dark:border-rose-400/40 dark:bg-slate-900/95 dark:text-slate-100 dark:shadow-[0_18px_40px_-14px_rgba(0,0,0,0.75)]",
    badge:
      "bg-rose-500/15 text-rose-700 ring-1 ring-rose-500/35 dark:bg-rose-400/15 dark:text-rose-300 dark:ring-rose-400/35",
    dot: "bg-rose-500 dark:bg-rose-400",
  },
};

type TaglineListener = (item: ToastItem) => void;

const listeners = new Set<TaglineListener>();
const rotationIndex: Partial<Record<CommentaryTaglineKind, number>> = {};
let nextToastId = 1;

export function emitCommentaryTagline(kind: CommentaryTaglineKind): void {
  const config = TAGLINES[kind];
  const currentIndex = rotationIndex[kind] ?? 0;
  const line =
    config.lines[currentIndex % config.lines.length] ?? config.lines[0];
  rotationIndex[kind] = (currentIndex + 1) % config.lines.length;

  const item: ToastItem = {
    id: nextToastId++,
    kind,
    text: line,
    accent: config.accent,
    badge: config.badge,
  };

  for (const listener of listeners) {
    listener(item);
  }
}

export function CommentaryToast() {
  const [toast, setToast] = useState<ToastItem | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const handleToast: TaglineListener = (item) => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
      setToast(item);
      timerRef.current = setTimeout(() => {
        setToast((current) => (current?.id === item.id ? null : current));
        timerRef.current = null;
      }, TOAST_DURATION_MS);
    };

    listeners.add(handleToast);
    return () => {
      listeners.delete(handleToast);
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="pointer-events-none fixed bottom-[calc(84px+env(safe-area-inset-bottom))] left-1/2 z-50 w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 min-[700px]:bottom-5"
    >
      {toast ? (
        <div
          key={toast.id}
          role="status"
          className={`toast-slide-up flex items-center gap-2.5 rounded-full border px-3.5 py-2 backdrop-blur-md ${ACCENT_STYLES[toast.accent].container}`}
        >
          <span
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wider uppercase ${ACCENT_STYLES[toast.accent].badge}`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${ACCENT_STYLES[toast.accent].dot}`}
              aria-hidden="true"
            />
            {toast.badge}
          </span>
          <span className="truncate text-xs font-semibold tracking-tight sm:text-sm">
            {toast.text}
          </span>
        </div>
      ) : null}
    </div>
  );
}
