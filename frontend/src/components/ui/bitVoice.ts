import { useSyncExternalStore } from 'react';

/** Настроение реплики: подкрашивает облачко Бита. */
export type BitTone = 'calm' | 'cheer' | 'fire' | 'focus';

export interface BitLine {
  id: number;
  text: string;
  tone: BitTone;
}

let current: BitLine | null = null;
let seq = 0;
const listeners = new Set<() => void>();

/** Бит говорит реплику в шапке (облачко над страницей, несколько секунд). */
export const bitSay = (text: string, tone: BitTone = 'calm') => {
  current = { id: ++seq, text, tone };
  listeners.forEach((l) => l());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useBitVoice = () => useSyncExternalStore(subscribe, () => current, () => null);

/** Случайная фраза, не повторяющая прошлую из того же набора. */
const lastPicked = new Map<string, string>();
export const pickLine = (key: string, lines: string[]) => {
  const pool = lines.length > 1 ? lines.filter((l) => l !== lastPicked.get(key)) : lines;
  const line = pool[Math.floor(Math.random() * pool.length)];
  lastPicked.set(key, line);
  return line;
};
