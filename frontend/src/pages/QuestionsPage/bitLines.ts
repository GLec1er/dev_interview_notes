import { pickLine } from '../../components/ui/bitVoice';
import type { BitTone } from '../../components/ui/bitVoice';
import { plural } from '../../utils/difficulty';
import type { Difficulty } from '../../utils/difficulty';
import { listModeOf } from './listMode';
import type { Status } from './urlState';

/** Реплики Бита на смену сортировки и фильтров на странице вопросов. */

const Q: [string, string, string] = ['вопрос', 'вопроса', 'вопросов'];
const q = (n: number) => `${n} ${plural(n, Q)}`;
/** «1 вопрос ждёт», «5 вопросов ждут». */
const wait = (n: number) => plural(n, ['ждёт', 'ждут', 'ждут']);

type Line = { text: string; tone: BitTone };

const SORT_LINES: Record<string, string[]> = {
  'updated_at:desc': [
    'Свежак! Сверху то, что недавно подкрутили. Проверим, что изменилось?',
    'Бип! Самое актуальное наверху. Начни с первого и не листай долго.',
  ],
  'created_at:desc': [
    'Новенькие! Ответь на свежий вопрос раньше всех.',
    'Свежая партия из печки. Пахнет собеседованием.',
  ],
  'created_at:asc': [
    'Классика жанра: эти вопросы любят задавать годами.',
    'Начинаем с истоков. Фундамент — это не скучно, это надёжно.',
  ],
  'difficulty:asc': [
    'Разминка! От простого к сложному — так мозг быстрее входит в поток.',
    'Сначала лёгкие: пара быстрых побед, и темп набран.',
  ],
  'difficulty:desc': [
    'Хардкор-режим включён! Застрял — разбей задачу на маленькие шаги.',
    'Сначала сложные? Уважаю. Ошибки здесь — лучшие учителя.',
  ],
  'title:asc': [
    'По алфавиту, как в словаре. Ищешь что-то конкретное — жми «/».',
    'А, Б, В… Порядок в голове начинается с порядка в списке.',
  ],
};
SORT_LINES['title:desc'] = SORT_LINES['title:asc'];

export const sortLine = (sort: string, dir: string): Line => {
  const key = `${sort}:${dir}`;
  return { text: pickLine(`sort:${key}`, SORT_LINES[key] ?? SORT_LINES['updated_at:desc']), tone: listModeOf(sort, dir).tone };
};

export const difficultyLine = (d: Difficulty | '', count: number | undefined): Line => {
  const n = count ?? 0;
  if (d === 'easy') return { tone: 'cheer', text: pickLine('d:easy', [`${q(n)} для разгона. Пять подряд — и ты в потоке.`, `Лёгкие — не значит лишние: на них проверяют базу. ${q(n)} ${wait(n)}.`]) };
  if (d === 'medium') return { tone: 'focus', text: pickLine('d:medium', [`${q(n)} среднего уровня — их чаще всего и спрашивают.`, `Золотая середина: ${q(n)}. Отвечай вслух, будто интервьюер рядом.`]) };
  if (d === 'hard') return { tone: 'fire', text: pickLine('d:hard', [`${q(n)} со звёздочкой. Даже я компилировался не с первого раза.`, `Сложные! Сначала назови идею решения, детали подтянутся.`]) };
  return { tone: 'calm', text: 'Все уровни вперемешку — почти как на настоящем интервью.' };
};

export const statusLine = (status: Status, counts: { fresh: number; review: number; passed: number; due?: number } | null): Line => {
  if (status === 'due') {
    const n = counts?.due ?? 0;
    return n
      ? { tone: 'focus', text: pickLine('s:due', [`${q(n)} пора освежить. Вспомни ответ до того, как откроешь эталон.`, `Память любит повторы: ${q(n)} ${wait(n)} сегодня.`]) }
      : { tone: 'cheer', text: 'На сегодня всё повторено. Остальное вернётся в свой срок!' };
  }
  if (status === 'new') {
    const n = counts?.fresh ?? 0;
    return { tone: 'cheer', text: n ? `Неизведанные земли: ${q(n)} ${wait(n)} первого ответа. Начни с одного.` : 'Нетронутых вопросов не осталось. Бип-бип, это впечатляет!' };
  }
  if (status === 'review') {
    const n = counts?.review ?? 0;
    return n
      ? { tone: 'focus', text: pickLine('s:review', [`Повторение — мать учения. ${q(n)} ${wait(n)} реванша.`, `${q(n)} на доработку. Закрой ответ и перескажи суть своими словами.`]) }
      : { tone: 'cheer', text: 'Слабых мест нет — всё, что начато, доведено до конца!' };
  }
  if (status === 'done') {
    const n = counts?.passed ?? 0;
    return n
      ? { tone: 'cheer', text: `Твоя коллекция побед: ${q(n)}. Освежи пару ответов, чтобы не остыли.` }
      : { tone: 'calm', text: 'Пока пусто, но первое «Знаю» уже совсем близко.' };
  }
  return { tone: 'calm', text: 'Весь список на месте. Выбирай, с чего начать.' };
};
