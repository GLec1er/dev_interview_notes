import { useCallback, useEffect, useState } from 'react';
import { questionService } from '../../services/questionService';
import { answerService } from '../../services/answerService';
import { categoryService } from '../../services/categoryService';
import type { Answer, Category, Question } from '../../types';

interface DetailState {
  question: Question | null;
  answers: Answer[];
  categories: Category[];
  error: string | null;
  /** Загрузка ответов не удалась (это не то же самое, что «ответов нет») */
  answersError: boolean;
}

export const useQuestionDetail = (questionId: string | undefined) => {
  const [state, setState] = useState<DetailState | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!questionId) return;
    let cancelled = false;

    (async () => {
      let question: Question;
      try {
        question = await questionService.getQuestion(questionId);
      } catch (err) {
        console.error('Failed to load question:', err);
        if (!cancelled) {
          setState({ question: null, answers: [], categories: [], error: 'Не удалось загрузить вопрос', answersError: false });
        }
        return;
      }

      const [categoriesRes, answersRes] = await Promise.allSettled([
        categoryService.getCategories(1, 100, true),
        answerService.getAnswers(questionId, undefined, undefined, undefined, undefined, true),
      ]);
      if (cancelled) return;

      if (categoriesRes.status === 'rejected') {
        console.warn('Failed to load categories:', categoriesRes.reason);
      }
      if (answersRes.status === 'rejected') {
        console.warn('Failed to load answers:', answersRes.reason);
      }

      setState((prev) => ({
        question,
        categories: categoriesRes.status === 'fulfilled' ? categoriesRes.value.items : prev?.categories ?? [],
        answers: answersRes.status === 'fulfilled' ? answersRes.value : [],
        error: null,
        answersError: answersRes.status === 'rejected',
      }));
    })();

    return () => {
      cancelled = true;
    };
  }, [questionId, reloadKey]);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  const removeAnswer = useCallback((answerId: string) => {
    setState((prev) => (prev ? { ...prev, answers: prev.answers.filter((a) => a.id !== answerId) } : prev));
  }, []);

  const question = state?.question ?? null;
  const categories = state?.categories ?? [];
  const category =
    (question?.category_id && categories.find((cat) => cat.id === question.category_id)) || question?.category || null;

  return {
    isLoading: Boolean(questionId) && state === null,
    error: questionId ? state?.error ?? null : 'Вопрос не найден',
    question,
    answers: state?.answers ?? [],
    answersError: state?.answersError ?? false,
    categories,
    category,
    reload,
    removeAnswer,
  };
};
