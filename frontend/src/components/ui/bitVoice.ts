import { useSyncExternalStore } from 'react';
import { playBitSound } from './bitSound';

/**
 * «Нервная система» Бита: реплики, движения и настроение. Модуль без React-состояния, поэтому
 * Бита может дёрнуть кто угодно — страница, мутация, глобальный обработчик кликов.
 */

/** Настроение реплики: подкрашивает облачко Бита и задаёт движение по умолчанию. */
export type BitTone = 'calm' | 'cheer' | 'fire' | 'focus';

/** Разовое движение аватара. */
export type BitMove = 'hop' | 'shake' | 'nod' | 'tilt' | 'spin' | 'glanceL' | 'glanceR' | 'perk' | 'wake';

/** Длительное состояние: слушает (печать, диктовка), думает (ИИ проверяет), спит (бездействие). */
export type BitMood = 'idle' | 'listening' | 'thinking' | 'sleeping';

export interface BitLine {
  id: number;
  text: string;
  tone: BitTone;
  /** 0 — фоновая (общие реакции, «чувства»), 1 — реплика страницы. */
  priority: number;
  at: number;
}

export interface BitPose {
  move: BitMove | null;
  moveId: number;
  mood: BitMood;
}

const TONE_MOVE: Record<BitTone, BitMove> = { calm: 'tilt', cheer: 'hop', fire: 'shake', focus: 'nod' };
/** Мелкие движения (взгляд, интерес) не перебивают только что начатое большое. */
const SOFT_MOVES = new Set<BitMove>(['glanceL', 'glanceR', 'perk']);
/** Сколько фоновая реплика уступает более важной, сказанной только что. */
const YIELD_MS = 2500;

const createSignal = () => {
  const listeners = new Set<() => void>();
  return {
    emit: () => listeners.forEach((l) => l()),
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
};

// ---- голос ----

let current: BitLine | null = null;
/** Последние реплики (новые сверху): диалог Бита показывает, что он недавно говорил. */
let history: BitLine[] = [];
const HISTORY_SIZE = 4;
let seq = 0;
const voice = createSignal();

// ---- поза ----

let pose: BitPose = { move: null, moveId: 0, mood: 'idle' };
let lastBigMoveAt = 0;
let typing = false;
let sleeping = false;
const holds: Record<'listening' | 'thinking', number> = { listening: 0, thinking: 0 };
const body = createSignal();

const recomputeMood = () => {
  const mood: BitMood = holds.thinking ? 'thinking' : holds.listening || typing ? 'listening' : sleeping ? 'sleeping' : 'idle';
  if (mood === pose.mood) return;
  pose = { ...pose, mood };
  body.emit();
};

/** Бит делает движение. Мягкое движение (взгляд) не прерывает большое, начатое меньше секунды назад. */
export const bitMove = (move: BitMove) => {
  const now = Date.now();
  if (SOFT_MOVES.has(move) && now - lastBigMoveAt < 1000) return;
  if (!SOFT_MOVES.has(move)) lastBigMoveAt = now;
  pose = { ...pose, move, moveId: pose.moveId + 1 };
  body.emit();
};

interface SayOptions {
  /** Движение вместо положенного по тону. */
  move?: BitMove;
  /** 0 — фоновая реплика: не перебивает реплику страницы, сказанную пару секунд назад. По умолчанию 1. */
  priority?: number;
}

/** Бит говорит реплику: облачко в шапке или строка ведущего (BitHost), плюс движение по тону. */
export const bitSay = (text: string, tone: BitTone = 'calm', { move, priority = 1 }: SayOptions = {}) => {
  const now = Date.now();
  if (current && priority < current.priority && now - current.at < YIELD_MS) return;
  current = { id: ++seq, text, tone, priority, at: now };
  history = [current, ...history.filter((l) => l.text !== text)].slice(0, HISTORY_SIZE);
  voice.emit();
  playBitSound(tone);
  bitMove(move ?? TONE_MOVE[tone]);
};

export const useBitVoice = () => useSyncExternalStore(voice.subscribe, () => current, () => null);
const NO_HISTORY: BitLine[] = [];
export const useBitHistory = () => useSyncExternalStore(voice.subscribe, () => history, () => NO_HISTORY);
export const useBitPose = () => useSyncExternalStore(body.subscribe, () => pose, () => pose);

/** Пока держится — Бит слушает или думает (диктовка, проверка ИИ). Возвращает отпускание. */
export const holdBitMood = (mood: 'listening' | 'thinking') => {
  holds[mood] += 1;
  recomputeMood();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    holds[mood] -= 1;
    recomputeMood();
  };
};

/** Для глобальных «чувств» Бита (bitSenses): печать и сон. */
export const setBitTyping = (value: boolean) => {
  typing = value;
  recomputeMood();
};
export const setBitSleeping = (value: boolean) => {
  sleeping = value;
  recomputeMood();
};
/** Бит занят (слушает диктовку или ждёт ИИ) — засыпать нельзя. */
export const isBitBusy = () => holds.listening > 0 || holds.thinking > 0;

// ---- ведущий на странице ----

/** Сколько BitHost сейчас на странице: пока он есть, реплики идут в него, а не облачком в шапку. */
let hosts = 0;
const hostSignal = createSignal();
export const registerBitHost = () => {
  hosts += 1;
  hostSignal.emit();
  return () => {
    hosts -= 1;
    hostSignal.emit();
  };
};
export const useBitHosted = () => useSyncExternalStore(hostSignal.subscribe, () => hosts > 0, () => false);

/** Случайная фраза, не повторяющая прошлую из того же набора. */
const lastPicked = new Map<string, string>();
export const pickLine = (key: string, lines: string[]) => {
  const pool = lines.length > 1 ? lines.filter((l) => l !== lastPicked.get(key)) : lines;
  const line = pool[Math.floor(Math.random() * pool.length)];
  lastPicked.set(key, line);
  return line;
};

/** Только для тестов: сбросить состояние между кейсами. */
export const resetBitForTests = () => {
  current = null;
  history = [];
  pose = { move: null, moveId: 0, mood: 'idle' };
  lastBigMoveAt = 0;
  typing = false;
  sleeping = false;
  holds.listening = 0;
  holds.thinking = 0;
  voice.emit();
  body.emit();
};
