/**
 * Studio-grade procedural Web Audio micro-interaction sound synthesizer.
 * Operates with 0ms latency, zero external asset dependencies, and respects user preferences.
 */

const AUDIO_MUTE_STORAGE_KEY = 'canvas_audio_feedback_muted';

let audioCtx: AudioContext | null = null;
let isMuted: boolean | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') {
    return null;
  }
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    void audioCtx.resume();
  }
  return audioCtx;
}

export function isCanvasAudioMuted(): boolean {
  if (isMuted !== null) {
    return isMuted;
  }
  if (typeof window === 'undefined') {
    return true;
  }
  try {
    const stored = window.localStorage.getItem(AUDIO_MUTE_STORAGE_KEY);
    if (stored !== null) {
      isMuted = stored === 'true';
      return isMuted;
    }
    // Check prefers-reduced-motion
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      isMuted = true;
      return true;
    }
  } catch {
    // Ignore localStorage access restrictions
  }
  isMuted = false;
  return false;
}

export function setCanvasAudioMuted(muted: boolean): void {
  isMuted = muted;
  try {
    window.localStorage.setItem(AUDIO_MUTE_STORAGE_KEY, String(muted));
  } catch {
    // Ignore
  }
}

/**
 * Procedurally synthesizes a sound burst with envelope.
 */
function playTone(options: {
  frequency: number;
  type?: OscillatorType;
  duration: number;
  gain?: number;
  freqEnd?: number;
  detune?: number;
}) {
  if (isCanvasAudioMuted()) {
    return;
  }
  const ctx = getAudioContext();
  if (!ctx) {
    return;
  }

  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gainNode = ctx.createGain();

    osc.type = options.type ?? 'sine';
    osc.frequency.setValueAtTime(options.frequency, now);
    if (options.freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(10, options.freqEnd), now + options.duration);
    }
    if (options.detune !== undefined) {
      osc.detune.setValueAtTime(options.detune, now);
    }

    const peakGain = options.gain ?? 0.08;
    gainNode.gain.setValueAtTime(0.0001, now);
    gainNode.gain.linearRampToValueAtTime(peakGain, now + 0.008);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, now + options.duration);

    osc.connect(gainNode);
    gainNode.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + options.duration + 0.05);
  } catch {
    // Graceful fallback if audio is blocked
  }
}

/**
 * 1. Node Lift: subtle sub-bass lift chirp on grab (scale 1 -> 1.03)
 */
export function playNodeLift(): void {
  playTone({
    frequency: 90,
    freqEnd: 150,
    type: 'sine',
    duration: 0.06,
    gain: 0.06,
  });
}

/**
 * 2. Node Drop: tactile damped wooden settle thud on drop (overshoot -> bounce -> settle)
 */
export function playNodeDrop(): void {
  playTone({
    frequency: 120,
    freqEnd: 60,
    type: 'sine',
    duration: 0.08,
    gain: 0.08,
  });
}

/**
 * 3. Magnetic Snap: crisp micro-click when snapping to alignment guides or port
 */
export function playSnap(): void {
  playTone({
    frequency: 1800,
    freqEnd: 900,
    type: 'triangle',
    duration: 0.025,
    gain: 0.04,
  });
}

/**
 * 4. Connection Success: harmonic two-tone chord chime (C5 -> E5)
 */
export function playConnect(): void {
  if (isCanvasAudioMuted()) {
    return;
  }
  const ctx = getAudioContext();
  if (!ctx) {
    return;
  }
  const now = ctx.currentTime;

  playTone({
    frequency: 523.25, // C5
    type: 'sine',
    duration: 0.18,
    gain: 0.07,
  });
  window.setTimeout(() => {
    playTone({
      frequency: 659.25, // E5
      type: 'sine',
      duration: 0.22,
      gain: 0.07,
    });
  }, 50);
}

/**
 * 5. Disconnect: soft snap pop when cutting or detaching a wire
 */
export function playDisconnect(): void {
  playTone({
    frequency: 440,
    freqEnd: 220,
    type: 'triangle',
    duration: 0.05,
    gain: 0.06,
  });
}

/**
 * 6. Invalid Connection / Error: soft double dull thud (tactile, non-intrusive)
 */
export function playInvalid(): void {
  playTone({
    frequency: 140,
    freqEnd: 90,
    type: 'sine',
    duration: 0.06,
    gain: 0.09,
  });
  window.setTimeout(() => {
    playTone({
      frequency: 110,
      freqEnd: 70,
      type: 'sine',
      duration: 0.07,
      gain: 0.08,
    });
  }, 75);
}

/**
 * 7. Generation Success: radiant harmonic chime (C5 + E5 + G5)
 */
export function playSuccess(): void {
  if (isCanvasAudioMuted()) {
    return;
  }
  const chords = [523.25, 659.25, 783.99]; // C5, E5, G5
  chords.forEach((freq, idx) => {
    window.setTimeout(() => {
      playTone({
        frequency: freq,
        type: 'sine',
        duration: 0.35,
        gain: 0.05,
      });
    }, idx * 45);
  });
}
