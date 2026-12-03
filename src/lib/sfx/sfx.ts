/**
 * Sound effects, synthesized with the Web Audio API (ADR 0020): no audio files, nothing to
 * license, nothing to download. Each sound is a few oscillators and filtered noise with a
 * short volume envelope.
 *
 * Browsers only allow audio after the person has interacted with the page, which is fine:
 * every sound here answers an action. The mute choice is remembered in localStorage.
 */

const VOLUME = 0.22; // quiet on purpose
const MUTE_KEY = "wishdeck:muted";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;

export function isMuted(): boolean {
  return typeof localStorage !== "undefined" && localStorage.getItem(MUTE_KEY) === "1";
}

const MUTE_EVENT = "wishdeck:mute";

export function setMuted(muted: boolean): void {
  localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  if (master) master.gain.value = muted ? 0 : VOLUME;
  window.dispatchEvent(new Event(MUTE_EVENT));
}

/** For useSyncExternalStore: notify when the mute setting changes (here or in another tab). */
export function subscribeMuted(onChange: () => void): () => void {
  window.addEventListener(MUTE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(MUTE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function audio(): AudioContext | null {
  if (typeof window === "undefined" || isMuted()) return null;
  if (!ctx) {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = VOLUME;
    master.connect(ctx.destination);
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

/** A pitched tone with a fast attack and exponential fade. */
function tone(
  ac: AudioContext,
  {
    freq,
    to,
    at = 0,
    dur,
    type = "sine",
    gain = 0.3,
  }: {
    freq: number;
    to?: number;
    at?: number;
    dur: number;
    type?: OscillatorType;
    gain?: number;
  },
) {
  const start = ac.currentTime + at;
  const osc = ac.createOscillator();
  const env = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, start + dur);
  env.gain.setValueAtTime(0.0001, start);
  env.gain.exponentialRampToValueAtTime(gain, start + 0.008);
  env.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  osc.connect(env).connect(master!);
  osc.start(start);
  osc.stop(start + dur + 0.02);
}

/** A burst of filtered noise: whooshes, snaps and swishes. */
function hiss(
  ac: AudioContext,
  {
    from,
    to,
    at = 0,
    dur,
    gain = 0.3,
    filter = "bandpass",
  }: {
    from: number;
    to?: number;
    at?: number;
    dur: number;
    gain?: number;
    filter?: BiquadFilterType;
  },
) {
  if (!noise) {
    noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const start = ac.currentTime + at;
  const src = ac.createBufferSource();
  const bandpass = ac.createBiquadFilter();
  const env = ac.createGain();
  src.buffer = noise;
  bandpass.type = filter;
  bandpass.Q.value = 0.9;
  bandpass.frequency.setValueAtTime(from, start);
  if (to) bandpass.frequency.exponentialRampToValueAtTime(to, start + dur);
  env.gain.setValueAtTime(0.0001, start);
  env.gain.exponentialRampToValueAtTime(gain, start + 0.01);
  env.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  src.connect(bandpass).connect(env).connect(master!);
  src.start(start);
  src.stop(start + dur + 0.02);
}

function play(sound: (ac: AudioContext) => void) {
  const ac = audio();
  if (ac) sound(ac);
}

export const sfx = {
  /** Crossing the swipe line: a tiny click. */
  tick: () => play((ac) => tone(ac, { freq: 1900, dur: 0.035, type: "square", gain: 0.05 })),
  /** A card dealt from the pile: a short slide. */
  deal: () => play((ac) => hiss(ac, { from: 2600, to: 900, dur: 0.09, gain: 0.18 })),
  /** Want: the stamp thunks, then the card snaps into the collection. */
  want: () =>
    play((ac) => {
      tone(ac, { freq: 150, to: 55, dur: 0.18, gain: 0.55 });
      hiss(ac, { from: 3500, dur: 0.05, gain: 0.25, filter: "highpass" });
      tone(ac, { freq: 660, at: 0.14, dur: 0.12, type: "triangle", gain: 0.22 });
      tone(ac, { freq: 990, at: 0.22, dur: 0.22, type: "triangle", gain: 0.22 });
    }),
  /** Pass: a flicked card whooshing away. */
  pass: () =>
    play((ac) => {
      hiss(ac, { from: 1800, to: 380, dur: 0.24, gain: 0.32 });
      tone(ac, { freq: 220, to: 120, dur: 0.12, type: "triangle", gain: 0.1 });
    }),
  /** Flipping a card over (details), or back. */
  flip: () =>
    play((ac) => {
      hiss(ac, { from: 3200, to: 1400, dur: 0.08, gain: 0.22 });
      hiss(ac, { from: 2600, to: 1100, at: 0.09, dur: 0.1, gain: 0.18 });
    }),
  /** Turning a binder page: a soft paper sweep and the page settling. */
  page: () =>
    play((ac) => {
      hiss(ac, { from: 1600, to: 500, dur: 0.22, gain: 0.2 });
      tone(ac, { freq: 110, to: 70, at: 0.16, dur: 0.08, type: "triangle", gain: 0.12 });
    }),
  /** A Holo card revealed: bright bells over a shimmer. */
  holo: () =>
    play((ac) => {
      [1318.5, 1568, 1975.5, 2637].forEach((freq, i) =>
        tone(ac, { freq, at: i * 0.065, dur: 0.55, gain: 0.16 }),
      );
      hiss(ac, { from: 6000, dur: 0.6, gain: 0.08, filter: "highpass" });
    }),
  /** Level up: a rising arpeggio. */
  levelUp: () =>
    play((ac) =>
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) =>
        tone(ac, { freq, at: i * 0.09, dur: 0.32, type: "triangle", gain: 0.24 }),
      ),
    ),
  /** Achievement unlocked: two clear notes. */
  achievement: () =>
    play((ac) => {
      tone(ac, { freq: 880, dur: 0.12, gain: 0.25 });
      tone(ac, { freq: 1318.5, at: 0.1, dur: 0.4, gain: 0.25 });
    }),
};
