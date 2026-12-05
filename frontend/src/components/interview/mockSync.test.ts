import { describe, expect, it } from 'vitest';
import { answerPayload } from './mockSync';
import type { QuestionResult } from './session';

describe('answerPayload', () => {
  it('sends the client score for a code task: tests and explanation averaged', () => {
    const result = { withText: true, code: { code: 'def f(): pass', score: 8 }, textSelf: 'knew' } as QuestionResult;
    expect(answerPayload(result)).toMatchObject({ review_id: null, score: 8, self_mark: null, answered: true });
  });

  it('sends no score until both parts of a code task are graded', () => {
    const result = { withText: true, code: { code: 'def f(): pass', score: 8 } } as QuestionResult;
    expect(answerPayload(result)).toMatchObject({ score: null, self_mark: null, answered: true });
  });
});
