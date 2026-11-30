import type { ThemeMode } from '../theme/tokens';
import { difficultyPalette } from '../theme/tokens';

export type Difficulty = 'easy' | 'medium' | 'hard';

export const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard'];

export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  easy: 'Лёгкий',
  medium: 'Средний',
  hard: 'Сложный',
};

/** API и избранное могут прислать метку в любом регистре (EASY, Easy, easy). */
export const normalizeDifficulty = (value?: string | null): Difficulty | null => {
  const v = (value ?? '').toLowerCase();
  return v === 'easy' || v === 'medium' || v === 'hard' ? v : null;
};

export const getDifficultyLabel = (value?: string | null): string => {
  const d = normalizeDifficulty(value);
  return d ? DIFFICULTY_LABELS[d] : '—';
};

export const getDifficultyColors = (value: string | null | undefined, mode: ThemeMode) => {
  const d = normalizeDifficulty(value) ?? 'medium';
  return difficultyPalette[mode][d];
};

export type CompanyLevel = 'junior' | 'middle' | 'senior';

export const COMPANY_LEVEL_LABELS: Record<CompanyLevel, string> = {
  junior: 'Junior',
  middle: 'Middle',
  senior: 'Senior',
};

export const getCompanyLevelLabel = (value?: string | null): string => {
  const v = (value ?? '').toLowerCase() as CompanyLevel;
  return COMPANY_LEVEL_LABELS[v] ?? value ?? '';
};

/** Русское склонение: plural(5, ['вопрос', 'вопроса', 'вопросов']). */
export const plural = (n: number, forms: [string, string, string]): string => {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return forms[0];
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1];
  return forms[2];
};
