import { useTokens } from '../../theme/tokens';
import { STRONG_SCORE, WEAK_SCORE } from './session';

export const scoreLabel = (score: number) =>
  score >= 9 ? 'Сильный ответ' : score >= STRONG_SCORE ? 'Хороший ответ' : score >= WEAK_SCORE ? 'Приемлемо' : score >= 4 ? 'Слабо' : 'Не засчитано';

export const useScoreColors = () => {
  const { c } = useTokens();
  return (score: number) =>
    score >= STRONG_SCORE
      ? { fg: c.success, bg: c.successSoft }
      : score >= 5
        ? { fg: c.warning, bg: c.warningSoft }
        : { fg: c.danger, bg: c.dangerSoft };
};
