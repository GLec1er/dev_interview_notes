import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { answerService } from '../services/answerService';
import { questionService } from '../services/questionService';
import type { Answer, AnswerCreate, QuestionCreate, QuestionUpdate } from '../types';
import { keys } from './keys';
import { fetchQuestionList } from './questions';

/** Мутации вопросов админки: после любой из них сбрасываем весь префикс `questions`. */
export const useSaveQuestion = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id?: string; data: QuestionCreate | QuestionUpdate }) =>
      id ? questionService.updateQuestion(id, data as QuestionUpdate) : questionService.createQuestion(data as QuestionCreate),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.questions.all }),
  });
};

export const useDeleteQuestion = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => questionService.deleteQuestion(id),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.questions.all }),
  });
};

/** Серверный поиск вопросов для выбора (`GET /questions/?q=…&limit=20`). */
export const useQuestionSearch = (q: string) =>
  useQuery({
    queryKey: keys.admin('question-search', { q }),
    queryFn: ({ signal }) => fetchQuestionList({ page: 1, limit: 20, q, published: undefined }, signal).then((r) => r.items),
    staleTime: 30_000,
  });

/** Ответы выбранного вопроса (админ видит и черновики). */
export const useAdminAnswers = (questionId: string | undefined) =>
  useQuery({
    queryKey: keys.admin('answers', { questionId }),
    enabled: Boolean(questionId),
    queryFn: (): Promise<Answer[]> => answerService.getAnswers(questionId!),
  });

export const useSaveAnswer = (questionId: string | undefined) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id?: string; data: AnswerCreate }) =>
      id ? answerService.updateAnswer(questionId!, id, data) : answerService.createAnswer(questionId!, data),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: keys.admin('answers', { questionId }) });
      void qc.invalidateQueries({ queryKey: keys.questions.all });
    },
  });
};

export const useDeleteAnswer = (questionId: string | undefined) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => answerService.deleteAnswer(questionId!, id),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: keys.admin('answers', { questionId }) });
      void qc.invalidateQueries({ queryKey: keys.questions.all });
    },
  });
};
