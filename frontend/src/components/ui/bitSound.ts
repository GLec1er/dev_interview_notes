import { useSyncExternalStore } from 'react';
import { storage } from '../../lib/storage';

/**
 * Голос Бита: короткие 8-битные «бипы», синтезируются Web Audio, без файлов.
 * Включается переключателем в диалоге Бита, выбор хранится в браузере.
 */

export type BitSound = 'calm' | 'cheer' | 'fire' | 'focus' | 'open' | 'poke';

const KEY = 'bit:sound';
/** Ноты (Гц): у каждого настроения своя интонация. */
const MELODIES: Record<BitSound, number[]> = {
  cheer: [660, 880],
  focus: [587, 698],
  calm: [523, 392],
  fire: [440, 330, 494],
  open: [392, 523, 659],
  poke: [988],
};
const NOTE_S = 0.075;
const GAP_S = 0.025;
const VOLUME = 0.035;
/** Чаще не пищим: серия реплик подряд звучит одним бипом. */
const MIN_INTERVAL_MS = 300;

let enabled = storage.get(KEY) !== '0';
const listeners = new Set<() => void>();
let ctx: AudioContext | null = null;
let lastPlayed = 0;
// Браузер разрешает звук только после жеста пользователя: до него молчим, а не сыплем предупреждениями
let unlocked = false;
if (typeof window !== 'undefined') {
  const unlock = () => {
    unlocked = true;
  };
  window.addEventListener('pointerdown', unlock, { once: true, capture: true });
  window.addEventListener('keydown', unlock, { once: true, capture: true });
}

export const setBitSoundEnabled = (value: boolean) => {
  enabled = value;
  storage.set(KEY, value ? '1' : '0');
  listeners.forEach((l) => l());
};

export const useBitSoundEnabled = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => enabled,
    () => enabled,
  );

export const playBitSound = (kind: BitSound) => {
  if (!enabled || !unlocked || typeof window === 'undefined' || document.visibilityState !== 'visible') return;
  const now = Date.now();
  if (now - lastPlayed < MIN_INTERVAL_MS) return;
  lastPlayed = now;
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    ctx ??= new Ctor();
    if (ctx.state === 'suspended') void ctx.resume();
    const start = ctx.currentTime + 0.01;
    MELODIES[kind].forEach((freq, i) => {
      const at = start + i * (NOTE_S + GAP_S);
      const osc = ctx!.createOscillator();
      const gain = ctx!.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, at);
      // мягкая атака и затухание: без щелчков
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(VOLUME, at + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + NOTE_S);
      osc.connect(gain).connect(ctx!.destination);
      osc.start(at);
      osc.stop(at + NOTE_S + 0.02);
    });
  } catch {
    /* звук — украшение: если Web Audio недоступен, Бит просто молчит */
  }
};
