import type { MockAnswerUpdate } from '../../types';
import { isAnswered, type QuestionResult, scoreOf } from './session';

/**
 * Итог вопроса для сервера. Балл ИИ сервер считает сам по `review_id` (с уточнениями),
 * поэтому для обычного ответа шлём только id проверки. Для конструктора, конструктора с текстом
 * и задачи с кодом — балл с клиента (сборку и тесты ИИ не проверяет), для самооценки — отметку.
 */
export const answerPayload = (result: QuestionResult | undefined): MockAnswerUpdate => {
  const build = result?.build !== undefined || result?.code !== undefined;
  const aiOnly = Boolean(result?.review) && !build && !result?.withText;
  return {
    review_id: aiOnly ? result!.review!.review_id : null,
    score: aiOnly ? null : build ? (scoreOf(result) ?? null) : null,
    self_mark: !result?.review && !build ? (result?.self ?? null) : null,
    answered: isAnswered(result),
    revealed: Boolean(result?.revealed),
    seconds_spent: result?.seconds ?? 0,
    overtime: Boolean(result?.overtime),
    gaps: result?.review?.gaps.slice(0, 3) ?? [],
  };
};

/** Подпись итога для сравнения: PUT уходит, только если что-то поменялось. */
export const payloadKey = (payload: MockAnswerUpdate) => JSON.stringify(payload);
