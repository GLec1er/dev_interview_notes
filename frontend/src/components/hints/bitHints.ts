import type { BitTone } from '../ui/bitVoice';
import { pickLine } from '../ui/bitVoice';

type Line = { text: string; tone: BitTone };

/** Бит реагирует на взятую подсказку: честно про цену, но без укора. */
export const hintLine = (taken: number): Line =>
  taken <= 1
    ? {
        tone: 'focus',
        text: pickLine('hint:1', [
          'Держи направление. С одной подсказкой ещё можно получить «Прошёл» — дальше сам.',
          'Подсказка — не поражение. Зацепись за неё и рассуждай вслух.',
        ]),
      }
    : {
        tone: 'calm',
        text: pickLine('hint:2', [
          'Вот план. Дальше максимум «Частично», но разобраться сейчас важнее оценки.',
          'План ответа у тебя. Собери его своими словами — вопрос вернётся на повторение через пару дней.',
        ]),
      };
