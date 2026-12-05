/**
 * Главы симулятора: каждая — свой чанк, грузится по требованию.
 * Глава — функция от ChapterScope (то, что iframe-версия брала из window): LabKit и ссылка на саму главу (LAB).
 */
import { LabKit } from '../kit';
import type { ChapterScope, Lab } from '../types';

type ChapterModule = { default: (g: ChapterScope) => Lab };

const CHAPTERS: Record<number, () => Promise<ChapterModule>> = {
  1: () => import('./ch1'),
  2: () => import('./ch2'),
  3: () => import('./ch3'),
  4: () => import('./ch4'),
  5: () => import('./ch5'),
  6: () => import('./ch6'),
  7: () => import('./ch7'),
  8: () => import('./ch8'),
  9: () => import('./ch9'),
  10: () => import('./ch10'),
  11: () => import('./ch11'),
  12: () => import('./ch12'),
  13: () => import('./ch13'),
  14: () => import('./ch14'),
  15: () => import('./ch15'),
  16: () => import('./ch16'),
  17: () => import('./ch17'),
  18: () => import('./ch18'),
  19: () => import('./ch19'),
  20: () => import('./ch20'),
  21: () => import('./ch21'),
  22: () => import('./ch22'),
  23: () => import('./ch23'),
};

/** Номера глав, для которых есть данные симулятора. */
export const CHAPTER_NUMBERS: readonly number[] = Object.keys(CHAPTERS).map(Number);

/** Загружает главу n. Каждый вызов собирает новый объект главы: состояние (кэш стрелок _pairs) не делится. */
export async function loadChapter(n: number): Promise<Lab> {
  const load = CHAPTERS[n];
  if (!load) throw new Error(`Нет главы симулятора ${n}`);
  const { default: chapter } = await load();
  const g: ChapterScope = { LabKit };
  // summary.script и estimate главы обращаются к самой главе через g.LAB уже после создания.
  const lab = chapter(g);
  g.LAB = lab;
  return lab;
}
