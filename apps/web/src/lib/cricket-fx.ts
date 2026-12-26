"use client";

import { useSyncExternalStore } from "react";

export type CricketSoundKind = "shot" | "boundary" | "six" | "wicket" | "click";

const STORAGE_KEY = "twelfthman:sound";
const soundListeners = new Set<() => void>();

let audioContext: AudioContext | null = null;
let cachedNoiseBuffer: AudioBuffer | null = null;
let hasUserGesture = false;
let masterGainNode: GainNode | null = null;
const lastPlayedByKind = new Map<CricketSoundKind, number>();
const SOUND_COOLDOWN_MS: Record<CricketSoundKind, number> = {
  shot: 90,
  boundary: 220,
  six: 260,
  wicket: 260,
  click: 60,
};

function installGestureUnlock(): void {
  if (typeof window === "undefined" || hasUserGesture) {
    return;
  }
  const unlock = () => {
    hasUserGesture = true;
    window.removeEventListener("pointerdown", unlock, true);
    window.removeEventListener("keydown", unlock, true);
    window.removeEventListener("touchstart", unlock, true);
    if (audioContext && audioContext.state === "suspended") {
      void audioContext.resume().catch(() => {
        // Ignore autoplay resume rejection.
      });
    }
  };
  window.addEventListener("pointerdown", unlock, {
    capture: true,
    once: true,
  });
  window.addEventListener("keydown", unlock, { capture: true, once: true });
  window.addEventListener("touchstart", unlock, { capture: true, once: true });
}

installGestureUnlock();

function readStoredSoundEnabled(): boolean {
  if (typeof window === "undefined") {
    return true;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === "0" || raw === "false") {
      return false;
    }
    return true;
  } catch {
    return true;
  }
}

function subscribeSoundEnabled(listener: () => void): () => void {
  soundListeners.add(listener);

  if (typeof window === "undefined") {
    return () => {
      soundListeners.delete(listener);
    };
  }

  const handleStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) {
      listener();
    }
  };

  window.addEventListener("storage", handleStorage);
  return () => {
    soundListeners.delete(listener);
    window.removeEventListener("storage", handleStorage);
  };
}

function emitSoundPreferenceChange(): void {
  for (const listener of soundListeners) {
    listener();
  }
}

export function useSoundEnabled(): boolean {
  return useSyncExternalStore(
    subscribeSoundEnabled,
    readStoredSoundEnabled,
    () => true,
  );
}

export function toggleSoundEnabled(): boolean {
  const next = !readStoredSoundEnabled();
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, next ? "true" : "false");
    } catch {
      // Ignore storage errors (private mode / quota).
    }
  }
  emitSoundPreferenceChange();
  if (next) {
    hasUserGesture = true;
    playCricketSound("click");
  }
  return next;
}

type AudioContextCtor = new () => AudioContext;

function getAudioContext(): { ctx: AudioContext; out: AudioNode } | null {
  if (typeof window === "undefined" || !hasUserGesture) {
    return null;
  }
  try {
    if (!audioContext) {
      const win = window as Window & {
        AudioContext?: AudioContextCtor;
        webkitAudioContext?: AudioContextCtor;
      };
      const Ctor = win.AudioContext ?? win.webkitAudioContext;
      if (!Ctor) {
        return null;
      }
      audioContext = new Ctor();
      masterGainNode = audioContext.createGain();
      masterGainNode.gain.setValueAtTime(0.8, audioContext.currentTime);
      masterGainNode.connect(audioContext.destination);
    }
    const ctx = audioContext;
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {
        // Ignore autoplay resume rejection.
      });
    }
    return { ctx, out: masterGainNode ?? ctx.destination };
  } catch {
    return null;
  }
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (cachedNoiseBuffer && cachedNoiseBuffer.sampleRate === ctx.sampleRate) {
    return cachedNoiseBuffer;
  }
  const durationSeconds = 1.2;
  const frameCount = Math.floor(ctx.sampleRate * durationSeconds);
  const buffer = ctx.createBuffer(1, frameCount, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < frameCount; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  cachedNoiseBuffer = buffer;
  return buffer;
}

function playBatCrack(
  ctx: AudioContext,
  out: AudioNode,
  startTime: number,
  gainScale: number,
  bodyFrequency: number,
): void {
  // Short bandpass-filtered noise burst simulates the leather-on-willow transient.
  const noiseSource = ctx.createBufferSource();
  noiseSource.buffer = getNoiseBuffer(ctx);

  const bandpass = ctx.createBiquadFilter();
  bandpass.type = "bandpass";
  bandpass.frequency.setValueAtTime(1650, startTime);
  bandpass.Q.setValueAtTime(1.8, startTime);

  const noiseGain = ctx.createGain();
  noiseGain.gain.setValueAtTime(0.0001, startTime);
  noiseGain.gain.linearRampToValueAtTime(0.32 * gainScale, startTime + 0.004);
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.065);

  noiseSource.connect(bandpass);
  bandpass.connect(noiseGain);
  noiseGain.connect(out);
  noiseSource.start(startTime);
  noiseSource.stop(startTime + 0.08);

  // Resonant woody pop around 420Hz for the sweet-spot willow ping.
  const osc = ctx.createOscillator();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(bodyFrequency, startTime);
  osc.frequency.exponentialRampToValueAtTime(
    bodyFrequency * 0.42,
    startTime + 0.085,
  );

  const oscGain = ctx.createGain();
  oscGain.gain.setValueAtTime(0.0001, startTime);
  oscGain.gain.linearRampToValueAtTime(0.38 * gainScale, startTime + 0.003);
  oscGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.095);

  osc.connect(oscGain);
  oscGain.connect(out);
  osc.start(startTime);
  osc.stop(startTime + 0.11);
}

function playWoodTap(
  ctx: AudioContext,
  out: AudioNode,
  startTime: number,
  frequency: number,
  duration: number,
  gainLevel: number,
): void {
  const osc = ctx.createOscillator();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(frequency, startTime);
  osc.frequency.exponentialRampToValueAtTime(
    frequency * 0.52,
    startTime + duration,
  );

  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(frequency * 1.15, startTime);
  filter.Q.setValueAtTime(2.4, startTime);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(gainLevel, startTime + 0.0025);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(out);
  osc.start(startTime);
  osc.stop(startTime + duration + 0.02);
}

function playStadiumSwell(
  ctx: AudioContext,
  out: AudioNode,
  startTime: number,
  frequencies: readonly number[],
  duration: number,
  chordPeakGain: number,
  crowdPeakGain: number,
): void {
  // Subtle harmonic chord swell
  const perNoteGain = chordPeakGain / Math.max(1, frequencies.length);
  for (const freq of frequencies) {
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(perNoteGain, startTime + 0.09);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(out);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.03);
  }

  // Soft bandpass-filtered crowd cheer wash
  const crowd = ctx.createBufferSource();
  crowd.buffer = getNoiseBuffer(ctx);

  const crowdFilter = ctx.createBiquadFilter();
  crowdFilter.type = "bandpass";
  crowdFilter.frequency.setValueAtTime(920, startTime);
  crowdFilter.frequency.linearRampToValueAtTime(
    1280,
    startTime + duration * 0.4,
  );
  crowdFilter.frequency.linearRampToValueAtTime(760, startTime + duration);
  crowdFilter.Q.setValueAtTime(0.9, startTime);

  const crowdGain = ctx.createGain();
  crowdGain.gain.setValueAtTime(0.0001, startTime);
  crowdGain.gain.linearRampToValueAtTime(crowdPeakGain, startTime + 0.14);
  crowdGain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  crowd.connect(crowdFilter);
  crowdFilter.connect(crowdGain);
  crowdGain.connect(out);
  crowd.start(startTime);
  crowd.stop(startTime + duration + 0.03);
}

export function playCricketSound(kind: CricketSoundKind): void {
  if (!readStoredSoundEnabled()) {
    return;
  }

  const nowMs = Date.now();
  const prevMs = lastPlayedByKind.get(kind) ?? 0;
  if (nowMs - prevMs < SOUND_COOLDOWN_MS[kind]) {
    return;
  }

  try {
    const audio = getAudioContext();
    if (!audio) {
      return;
    }
    lastPlayedByKind.set(kind, nowMs);
    const { ctx, out } = audio;

    const now = ctx.currentTime;

    switch (kind) {
      case "shot": {
        playBatCrack(ctx, out, now, 0.85, 420);
        break;
      }
      case "boundary": {
        playBatCrack(ctx, out, now, 1.0, 440);
        playStadiumSwell(
          ctx,
          out,
          now + 0.04,
          [392.0, 493.88, 587.33],
          0.62,
          0.14,
          0.055,
        );
        break;
      }
      case "six": {
        playBatCrack(ctx, out, now, 1.2, 470);
        playStadiumSwell(
          ctx,
          out,
          now + 0.045,
          [392.0, 493.88, 587.33, 783.99],
          0.95,
          0.18,
          0.085,
        );
        break;
      }
      case "wicket": {
        // Three staggered woody clicks dropping in pitch like flying stumps and bails.
        playWoodTap(ctx, out, now, 1080, 0.075, 0.34);
        playWoodTap(ctx, out, now + 0.062, 780, 0.085, 0.28);
        playWoodTap(ctx, out, now + 0.135, 520, 0.11, 0.24);
        playWoodTap(ctx, out, now + 0.02, 220, 0.12, 0.22);
        break;
      }
      case "click": {
        playWoodTap(ctx, out, now, 620, 0.04, 0.12);
        break;
      }
    }
  } catch {
    // Never interrupt UI interactions if Web Audio fails or is restricted.
  }
}
