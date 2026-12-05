import { describe, expect, it } from 'vitest';
import { answerPayload } from './mockSync';
import type { QuestionResult } from './session';
import { crossedEvents, formatLeft } from './time';
import type { AIReview } from '../../types';

const limits = { question: 300, total: 2700 };

describe('crossedEvents', () => {
  it('warns at 80% of the question time and once more when it runs out', () => {
    expect(crossedEvents({ question: 238, total: 500 }, { question: 239, total: 501 }, limits)).toEqual([]);
    expect(crossedEvents({ question: 239, total: 501 }, { question: 240, total: 502 }, limits)).toEqual(['question-warn']);
    expect(crossedEvents({ question: 299, total: 600 }, { question: 300, total: 601 }, limits)).toEqual(['question-over']);
    // дальше порогов нет: событие приходит один раз
    expect(crossedEvents({ question: 300, total: 601 }, { question: 301, total: 602 }, limits)).toEqual([]);
  });

  it('warns 5 minutes before the end of the interview and when the time is up', () => {
    expect(crossedEvents({ question: 10, total: 2399 }, { question: 11, total: 2400 }, limits)).toEqual(['total-warn']);
    expect(crossedEvents({ question: 10, total: 2699 }, { question: 11, total: 2700 }, limits)).toEqual(['total-over']);
  });
});

describe('formatLeft', () => {
  it('shows overtime with a plus', () => {
    expect(formatLeft(65)).toBe('01:05');
    expect(formatLeft(-5)).toBe('+00:05');
  });
});

const review = (over: Partial<AIReview> = {}): AIReview => ({
  review_id: 'r1',
  score: 7,
  summary: 's',
  strengths: [],
  gaps: ['a', 'b', 'c', 'd'],
  mistakes: [],
  improved_answer: '',
  follow_up: '',
  model: 'm',
  used_today: 1,
  daily_limit: 30,
  ...over,
});

describe('answerPayload', () => {
  it('sends only the review id for an AI-checked answer: the server scores it with follow-ups', () => {
    const result: QuestionResult = { answer: 'GIL', review: review(), seconds: 120, overtime: false, followUps: [{ question: 'q', score: 4 }] };
    expect(answerPayload(result)).toEqual({
      review_id: 'r1',
      score: null,
      self_mark: null,
      answered: true,
      revealed: false,
      seconds_spent: 120,
      overtime: false,
      gaps: ['a', 'b', 'c'],
    });
  });

  it('sends the self mark when there is no AI review', () => {
    const p = answerPayload({ answer: '', self: 'partial', seconds: 30, overtime: true });
    expect(p).toMatchObject({ review_id: null, score: null, self_mark: 'partial', overtime: true, seconds_spent: 30 });
  });

  it('sends an empty result for an untouched question', () => {
    expect(answerPayload(undefined)).toMatchObject({ review_id: null, score: null, self_mark: null, answered: false, seconds_spent: 0 });
  });
});
