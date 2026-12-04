import { useTokens } from '../../theme/tokens';
import type { MasteryLevel } from '../../types';

export const MASTERY_LEVELS: MasteryLevel[] = ['passed', 'partial', 'failed'];

export const MASTERY_LABEL: Record<MasteryLevel, string> = {
  passed: 'Прошёл',
  partial: 'Частично',
  failed: 'Не прошёл',
};

export const MASTERY_HINT: Record<MasteryLevel, string> = {
  passed: 'Могу ответить полностью',
  partial: 'Знаю суть, но есть пробелы',
  failed: 'Пока не могу ответить',
};

/** Уровень по оценке ИИ 0..10: 8+ — прошёл, 5–7 — частично, ниже — не прошёл. */
export const levelFromScore = (score: number): MasteryLevel => (score >= 8 ? 'passed' : score >= 5 ? 'partial' : 'failed');

export const useMasteryColor = () => {
  const { c } = useTokens();
  return (level: MasteryLevel | null) =>
    level === 'passed'
      ? { fg: c.success, bg: c.successSoft }
      : level === 'partial'
        ? { fg: c.warning, bg: c.warningSoft }
        : level === 'failed'
          ? { fg: c.danger, bg: c.dangerSoft }
          : { fg: c.textSubtle, bg: 'transparent' };
};

/** Текст для кнопки/подсказки: «Не отмечен» или название уровня. */
export const masteryText = (level: MasteryLevel | null) => (level ? MASTERY_LABEL[level] : 'Не отмечен');
