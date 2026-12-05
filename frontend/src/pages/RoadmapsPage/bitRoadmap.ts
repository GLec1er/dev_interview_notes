import { pickLine } from '../../components/ui/bitVoice';
import type { BitTone } from '../../components/ui/bitVoice';
import { plural } from '../../utils/difficulty';
import type { RoadmapStep } from './roadmapUtils';

/** Реплики Бита-штурмана на странице роадмапов. */

type Line = { text: string; tone: BitTone };
const Q: [string, string, string] = ['вопрос', 'вопроса', 'вопросов'];
const q = (n: number) => `${n} ${plural(n, Q)}`;

/** Что в шаге (или что в нём осталось): вопросы и глава симулятора, если шаг ведёт в неё. */
const scope = (step: RoadmapStep, onlyLeft: boolean): string => {
  const questions = onlyLeft ? step.items.filter((i) => !i.is_completed).length : step.items.length;
  const parts = questions > 0 ? [q(questions)] : [];
  if (step.link && !(onlyLeft && step.linkDone)) parts.push('глава симулятора');
  return parts.join(' и ') || q(0);
};

export const openLine = (title: string, steps: RoadmapStep[]): Line => {
  const total = steps.reduce((sum, s) => sum + s.total, 0);
  const done = steps.reduce((sum, s) => sum + s.completed, 0);
  const current = steps.find((s) => s.status === 'current');
  if (total > 0 && done === total) return { tone: 'cheer', text: `«${title}» пройден целиком. Освежи пару вопросов, чтобы не остыло.` };
  if (!done) return { tone: 'cheer', text: `Новый маршрут «${title}»! Начнём с шага «${current?.title ?? steps[0]?.title ?? 'первый'}».` };
  const percent = Math.round((done / total) * 100);
  return {
    tone: 'focus',
    text: current
      ? `«${title}»: пройдено ${percent}%. Сейчас шаг «${current.title}» — в нём осталось: ${scope(current, true)}.`
      : `«${title}»: пройдено ${percent}%. Продолжаем!`,
  };
};

export const stepLine = (step: RoadmapStep): Line => {
  if (step.total > 0 && step.completed === step.total) return { tone: 'cheer', text: `Шаг «${step.title}» уже закрыт. Можно повторить для уверенности.` };
  if (step.status === 'future') return { tone: 'calm', text: `Заглядываешь вперёд? «${step.title}» — ${scope(step, false)}. Но текущий шаг сам себя не пройдёт.` };
  if (step.link && step.items.length === 0) return { tone: 'focus', text: `«${step.title}»: открой главу в симуляторе, а потом отметь её пройденной.` };
  return { tone: 'focus', text: `«${step.title}»: ${step.completed} из ${step.total}. Возьми первый неотмеченный.` };
};

/** Реакция на ручную отметку главы симулятора в шаге-ссылке. */
export const linkLine = (step: RoadmapStep, done: boolean): Line =>
  done
    ? { tone: 'cheer', text: `Глава «${step.title}» отмечена. Так держать!` }
    : { tone: 'calm', text: 'Снял отметку с главы. Вернёмся к ней позже.' };

/**
 * Реакция на отметку вопроса в роадмапе. Шаги — состояние до клика.
 */
export const toggleLine = (steps: RoadmapStep[], itemId: string, completed: boolean): Line => {
  if (!completed) return { tone: 'calm', text: pickLine('rm:undo', ['Снял отметку. Честность — лучшая подготовка.', 'Окей, вернём его в план.']) };
  const index = steps.findIndex((s) => s.items.some((i) => i.id === itemId));
  const step = steps[index];
  if (!step) return { tone: 'cheer', text: 'Отмечено!' };
  const stepDone = step.completed + 1 >= step.total;
  const allDone = stepDone && steps.every((s, i) => i === index || s.completed >= s.total);
  if (allDone) return { tone: 'cheer', text: 'Роадмап пройден полностью! Бип-бип-бип, это победа!' };
  if (stepDone) {
    const next = steps.find((s, i) => i !== index && s.completed < s.total);
    return { tone: 'cheer', text: `Шаг «${step.title}» закрыт!${next ? ` Дальше — «${next.title}».` : ''}` };
  }
  const left = step.total - step.completed - 1;
  return {
    tone: 'cheer',
    text: pickLine('rm:done', [`Есть! В шаге «${step.title}» осталось ${q(left)}.`, `+1 к маршруту. До конца шага ${q(left)}.`]),
  };
};

export const professionLine = (profession: string, count: number): Line =>
  profession
    ? { tone: 'calm', text: count ? `Маршруты для «${profession}»: ${count}. Выбирай тот, что ближе к вакансии.` : `Для «${profession}» маршрутов пока нет.` }
    : { tone: 'calm', text: 'Показываю все маршруты.' };
