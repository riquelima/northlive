"use client";

type AudioSessionType = "auto" | "ambient" | "playback" | "transient" | "play-and-record";

type NavigatorWithAudioSession = Navigator & {
  audioSession?: {
    type: AudioSessionType;
  };
};

type WindowWithWebkitAudio = Window & {
  webkitAudioContext?: typeof AudioContext;
};

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const win = window as WindowWithWebkitAudio;
  const Ctor = window.AudioContext || win.webkitAudioContext;
  if (!Ctor) return null;

  try {
    const nav = window.navigator as NavigatorWithAudioSession;
    if (nav.audioSession && nav.audioSession.type !== "ambient") {
      // Ambient respects the iOS hardware Silent switch and mixes cleanly with music.
      nav.audioSession.type = "ambient";
    }
  } catch {
    /* ignore browsers restricting audioSession */
  }

  if (!sharedAudioCtx || sharedAudioCtx.state === "closed") {
    try {
      sharedAudioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  return sharedAudioCtx;
}

function triggerSoftTapEnvelope(ctx: AudioContext): void {
  const now = ctx.currentTime;

  // 1. Subtle low-mid tactile body (14ms damped sine)
  const bodyOsc = ctx.createOscillator();
  const bodyGain = ctx.createGain();
  bodyOsc.type = "sine";
  bodyOsc.frequency.setValueAtTime(680, now);
  bodyOsc.frequency.exponentialRampToValueAtTime(240, now + 0.014);

  bodyGain.gain.setValueAtTime(0.0001, now);
  bodyGain.gain.linearRampToValueAtTime(0.055, now + 0.0015);
  bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.015);

  bodyOsc.connect(bodyGain);
  bodyGain.connect(ctx.destination);
  bodyOsc.start(now);
  bodyOsc.stop(now + 0.017);

  // 2. Crisp 6ms micro-click transient
  const clickOsc = ctx.createOscillator();
  const clickGain = ctx.createGain();
  clickOsc.type = "triangle";
  clickOsc.frequency.setValueAtTime(1600, now);
  clickOsc.frequency.exponentialRampToValueAtTime(720, now + 0.006);

  clickGain.gain.setValueAtTime(0.0001, now);
  clickGain.gain.linearRampToValueAtTime(0.022, now + 0.0008);
  clickGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.007);

  clickOsc.connect(clickGain);
  clickGain.connect(ctx.destination);
  clickOsc.start(now);
  clickOsc.stop(now + 0.009);
}

/**
 * Plays a gentle 14ms iOS-style click on navigation taps.
 * Uses ambient audio session on iOS so it respects the hardware Silent switch.
 */
export function playNavClickSound(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    if (ctx.state === "suspended") {
      void ctx
        .resume()
        .then(() => {
          triggerSoftTapEnvelope(ctx);
        })
        .catch(() => undefined);
      return;
    }
    triggerSoftTapEnvelope(ctx);
  } catch {
    /* ignore audio errors on restricted devices */
  }
}

export function resetNavAudioForTests(): void {
  sharedAudioCtx = null;
}
