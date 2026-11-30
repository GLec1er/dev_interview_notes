import { useEffect, useState } from 'react';
import { questionService } from '../../services/questionService';
import type { Question } from '../../types';
import { DEFAULT_SORT_BY, DEFAULT_SORT_DIR } from '../QuestionsPage/QuestionsFilters';

const PAGE_SIZE = 100;
const MAX_PAGES = 20;

/** Следующий опубликованный вопрос той же категории в порядке списка вопросов по умолчанию. */
export const useNextQuestion = (question: Question | null) => {
  const [result, setResult] = useState<{ forId: string; nextId: string | null } | null>(null);
  const id = question?.id;
  const categoryId = question?.category_id;

  useEffect(() => {
    if (!id) return;
    let cancelled = false;

    (async () => {
      try {
        let found = false;
        for (let page = 1; page <= MAX_PAGES && !cancelled; page += 1) {
          const res = await questionService.getQuestions(
            page,
            PAGE_SIZE,
            true,
            undefined,
            DEFAULT_SORT_BY,
            DEFAULT_SORT_DIR,
            categoryId,
            true,
          );
          if (cancelled) return;
          if (found) {
            setResult({ forId: id, nextId: res.items[0]?.id ?? null });
            return;
          }
          const index = res.items.findIndex((item) => item.id === id);
          const isLastPage = page * PAGE_SIZE >= res.total || res.items.length === 0;
          if (index >= 0) {
            const next = res.items[index + 1];
            if (next || isLastPage) {
              setResult({ forId: id, nextId: next?.id ?? null });
              return;
            }
            found = true;
            continue;
          }
          if (isLastPage) break;
        }
        if (!cancelled) setResult({ forId: id, nextId: null });
      } catch (err) {
        console.warn('Failed to load next question:', err);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [id, categoryId]);

  return result && result.forId === id ? result.nextId : null;
};
