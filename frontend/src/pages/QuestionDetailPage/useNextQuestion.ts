import { useEffect, useState } from 'react';
import { questionService } from '../../services/questionService';
import type { Question } from '../../types';

/** Следующий опубликованный вопрос той же категории в порядке списка (новые сверху). */
export const useNextQuestion = (question: Question | null) => {
  const [result, setResult] = useState<{ forId: string; nextId: string | null } | null>(null);
  const id = question?.id;
  const categoryId = question?.category_id;

  useEffect(() => {
    if (!id) return;
    let cancelled = false;

    questionService
      .getQuestions(1, 200, true, undefined, 'created_at', 'desc', categoryId, true)
      .then((res) => {
        if (cancelled) return;
        const index = res.items.findIndex((item) => item.id === id);
        setResult({ forId: id, nextId: index >= 0 ? res.items[index + 1]?.id ?? null : null });
      })
      .catch((err) => console.warn('Failed to load next question:', err));

    return () => {
      cancelled = true;
    };
  }, [id, categoryId]);

  return result && result.forId === id ? result.nextId : null;
};
