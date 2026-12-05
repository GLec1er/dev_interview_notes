import type { AIReview, MasteryLevel, Question } from '../../types';
import type { FieldMark, PlacedField } from './constructor/schema';
import type { PlacedStep, StepMark } from './constructor/sequence';
import type { RunOutcome } from '../practice/task';
import { capScore } from '../hints/ladder';

/** Уровень по вопросу: ставит ИИ, сам кандидат — только если ИИ недоступен. */
export type SelfMark = 'knew' | 'partial' | 'missed';

/** В сессии уровень хранится по-старому (knew/partial/missed), в прогрессе — как степень знания. */
export const SELF_TO_LEVEL: Record<SelfMark, MasteryLevel> = { knew: 'passed', partial: 'partial', missed: 'failed' };
export const LEVEL_TO_SELF: Record<MasteryLevel, SelfMark> = { passed: 'knew', partial: 'partial', failed: 'missed' };

export interface QuestionResult {
  answer: string;
  review?: AIReview;
  /** Текст, который проверял ИИ: если ответ потом правили, оценка относится к старой версии. */
  reviewedAnswer?: string;
  self?: SelfMark;
  /** Эталон открыт до оценки: вопрос засчитан как «Не прошёл», проверка ИИ закрыта. */
  revealed?: boolean;
  /** Сколько подсказок взято до оценки: потолок балла 10 / 8 / 6. */
  hints?: number;
  /** Задание-конструктор: собранный порядок, после сдачи — балл и пометки строк. */
  build?: BuildResult;
  /** Задача с запуском кода: код кандидата, после сдачи — балл тестов. */
  code?: CodeResult;
  /** Конструктор или код рядом с текстом: итог — среднее балла сборки (тестов) и балла ответа. */
  withText?: boolean;
  /** Самооценка текстовой части, когда ИИ недоступен (в with_text `self` — итоговый уровень). */
  textSelf?: SelfMark;
  /** Уточняющие вопросы ИИ после проверки (до двух); последний может ждать ответа. */
  followUps?: FollowUpEntry[];
  /** Секунды на вопрос по таймеру (без ожидания ИИ). */
  seconds?: number;
  /** Время на вопрос вышло, ответ продолжили после лимита. */
  overtime?: boolean;
}

/** Уточнение интервьюера: вопрос и, когда кандидат ответил, оценка ответа. */
export interface FollowUpEntry {
  question: string;
  answer?: string;
  /** «Не знаю»: 0 баллов. */
  skipped?: boolean;
  score?: number;
  comment?: string;
}

/**
 * Итог вопроса с уточнениями: основной балл весит вдвое больше каждого уточнения,
 * (2·основной + Σ уточнений) / (2 + n), .5 округляется вверх — как на сервере.
 */
export const finalScore = (main: number, followUps: number[]) =>
  Math.floor((2 * main + followUps.reduce((a, b) => a + b, 0)) / (2 + followUps.length) + 0.5);

/** Баллы отвеченных уточнений по порядку. */
export const followUpScores = (result: QuestionResult | undefined): number[] =>
  (result?.followUps ?? []).map((f) => f.score).filter((s): s is number => typeof s === 'number');

/** Уточнение задано, но кандидат ушёл, не ответив. */
export const hasOpenFollowUp = (result: QuestionResult | undefined) =>
  Boolean(result?.followUps?.some((f) => f.score === undefined));

/** Оценка ИИ за текстовый ответ: с учётом уточнений, но не выше потолка за подсказки. */
export const aiScoreOf = (result: QuestionResult | undefined): number | undefined =>
  result?.review ? capScore(finalScore(result.review.score, followUpScores(result)), result.review.hints ?? 0) : undefined;

export interface BuildResult {
  /** Алгоритм из шагов: собранный порядок (у схемы пустой). */
  order: PlacedStep[];
  /** Схема БД: поля по таблицам с внешними ключами. */
  fields?: PlacedField[];
  /** Балл 0..10 фиксируется первой сдачей: перебором порядок не подобрать. */
  score?: number;
  marks?: StepMark[];
  fieldMarks?: FieldMark[];
  missing?: string[];
}

export interface CodeResult {
  code: string;
  /** Балл 0..10 за тесты фиксируется первой сдачей: дальше код можно чинить, но балл не меняется. */
  score?: number;
  /** Результат сдачи: какие тесты прошли. */
  outcome?: RunOutcome;
}

/** Самооценка текстовой части в баллах: середина диапазона уровня. */
export const TEXT_SELF_SCORE: Record<SelfMark, number> = { knew: 9, partial: 6, missed: 2 };

/** Балл текстового ответа: оценка ИИ, иначе самооценка. */
export const textScoreOf = (result: QuestionResult | undefined): number | undefined =>
  result?.review?.score ?? (result?.textSelf ? TEXT_SELF_SCORE[result.textSelf] : undefined);

/**
 * Балл по вопросу: оценка ИИ или балл сборки конструктора.
 * Для сборки с текстом — среднее двух частей с округлением вниз, пока обе не оценены — нет балла.
 */
export const scoreOf = (result: QuestionResult | undefined): number | undefined => {
  if (result?.withText) {
    const build = result.build?.score ?? result.code?.score;
    const text = textScoreOf(result);
    return build === undefined || text === undefined ? undefined : Math.floor((build + text) / 2);
  }
  return aiScoreOf(result) ?? result?.build?.score ?? result?.code?.score;
};

/** На вопрос ответили: есть текст, оценка или начатая сборка. */
export const isAnswered = (result: QuestionResult | undefined) =>
  Boolean(result?.answer?.trim() || result?.self || result?.build?.order.length || result?.build?.fields?.length || result?.code);

export interface InterviewOptions {
  /** 0 — все подходящие вопросы. */
  count: number;
  order: 'random' | 'sequential';
  difficulty: '' | 'easy' | 'medium' | 'hard';
  onlyNew: boolean;
  /** Уточняющие вопросы ИИ после проверки ответа; у старых сессий поля нет — включены. */
  followUps?: boolean;
}

export interface InterviewSession {
  v: 1;
  ids: string[];
  startedAt: number;
  finishedAt?: number;
  options: InterviewOptions;
  results: Record<string, QuestionResult>;
}

export const DEFAULT_OPTIONS: InterviewOptions = { count: 10, order: 'random', difficulty: '', onlyNew: true, followUps: true };
/** Порог «вопрос освоен» по шкале ИИ 0..10. */
export const STRONG_SCORE = 8;
export const WEAK_SCORE = 7;

const storageKey = (companyId: string) => `interview:v1:${companyId}`;

/** Сессия переживает перезагрузку и выход со страницы; хранилище может быть недоступно. */
export const loadSession = (companyId: string | undefined): InterviewSession | null => {
  if (!companyId) return null;
  try {
    const raw = window.localStorage.getItem(storageKey(companyId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as InterviewSession;
    return parsed?.v === 1 && Array.isArray(parsed.ids) && parsed.results ? parsed : null;
  } catch {
    return null;
  }
};

export const saveSession = (companyId: string | undefined, session: InterviewSession | null) => {
  if (!companyId) return;
  try {
    if (session) window.localStorage.setItem(storageKey(companyId), JSON.stringify(session));
    else window.localStorage.removeItem(storageKey(companyId));
  } catch {
    /* приватный режим или переполнение: сессия живёт только в памяти */
  }
};

/** Вопросы, подходящие под фильтры (без ограничения количества). */
export const eligibleQuestions = (questions: Question[], options: InterviewOptions, completed: Set<string>) =>
  questions.filter(
    (q) => (!options.difficulty || q.difficulty === options.difficulty) && (!options.onlyNew || !completed.has(q.id)),
  );

export const buildPlan = (
  questions: Question[],
  options: InterviewOptions,
  completed: Set<string>,
  random: () => number = Math.random,
): string[] => {
  const ids = eligibleQuestions(questions, options, completed).map((q) => q.id);
  if (options.order === 'random') {
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
  }
  return options.count > 0 ? ids.slice(0, options.count) : ids;
};

export const newSession = (ids: string[], options: InterviewOptions, now = Date.now()): InterviewSession => ({
  v: 1,
  ids,
  startedAt: now,
  options,
  results: {},
});

export type Outcome = 'strong' | 'ok' | 'weak' | 'skipped';

/** Итог по вопросу: оценка ИИ важнее самооценки. */
export const outcomeOf = (result: QuestionResult | undefined): Outcome => {
  const score = scoreOf(result);
  if (result?.revealed && score === undefined) return 'weak';
  if (score !== undefined) {
    if (score >= STRONG_SCORE) return 'strong';
    return score >= WEAK_SCORE ? 'ok' : 'weak';
  }
  if (result?.self === 'knew') return 'strong';
  if (result?.self === 'partial') return 'weak';
  if (result?.self === 'missed') return 'weak';
  return isAnswered(result) ? 'ok' : 'skipped';
};

export const summarize = (session: InterviewSession) => {
  const results = session.ids.map((id) => ({ id, result: session.results[id], outcome: outcomeOf(session.results[id]) }));
  const scores = results.map((r) => scoreOf(r.result)).filter((s): s is number => typeof s === 'number');
  return {
    results,
    answered: results.filter((r) => isAnswered(r.result)).length,
    reviewed: scores.length,
    average: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null,
    weakIds: results.filter((r) => r.outcome === 'weak' || r.outcome === 'skipped').map((r) => r.id),
    strongIds: results.filter((r) => r.outcome === 'strong').map((r) => r.id),
  };
};
