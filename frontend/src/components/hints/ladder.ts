import type { MasteryLevel } from '../../types';
import { plural } from '../../utils/difficulty';

/**
 * Лестница подсказок: подсказка 1 «с чего зайти» → подсказка 2 «план ответа» → эталон.
 * Потолок оценки по числу взятых подсказок — как на сервере (app/services/hints.py):
 * одна подсказка оставляет «Прошёл» (до 8/10), с планом ответа максимум «Частично» (до 6/10).
 */
export const HINT_SCORE_CAP = [10, 8, 6] as const;
export const MAX_HINTS = 2;

export const HINT_TITLES = ['С чего зайти', 'План ответа'] as const;

export const capScore = (score: number, hints: number) => Math.min(score, HINT_SCORE_CAP[Math.max(0, Math.min(hints, MAX_HINTS))]);

/** С двумя подсказками «Прошёл» засчитывается как «Частично». */
export const capLevel = (level: MasteryLevel, hints: number): MasteryLevel => (level === 'passed' && hints >= MAX_HINTS ? 'partial' : level);

/** «1 подсказка», «2 подсказки». */
export const hintsText = (n: number) => `${n} ${plural(n, ['подсказка', 'подсказки', 'подсказок'])}`;

/** «с подсказкой», «с подсказками». */
export const withHints = (n: number) => (n === 1 ? 'с подсказкой' : 'с подсказками');

/** Что даст следующая подсказка: подпись под кнопкой. */
export const nextHintCost = (taken: number) =>
  taken === 0 ? 'С одной подсказкой ещё можно получить «Прошёл»' : 'С планом ответа максимум — «Частично»';
