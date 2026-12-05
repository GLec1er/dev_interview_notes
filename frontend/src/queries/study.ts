import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../context/auth-context';
import api from '../services/api';
import type { QuestionAttempt, QuestionNote, StudyStreak } from '../types';
import { keys } from './keys';

/** Длина заметки — как на сервере. */
export const NOTE_MAX = 2000;

/** Все личные заметки одним запросом: значок в списке, страница вопроса, итоги собеседования. */
export const useNotes = () => {
  const { isAuthenticated } = useAuth();
  const query = useQuery({
    queryKey: keys.notes,
    enabled: isAuthenticated,
    queryFn: async ({ signal }) => (await api.get<{ items: QuestionNote[] }>('/me/notes', { signal })).data.items,
  });
  const byId = useMemo(() => new Map((query.data ?? []).map((n) => [n.question_id, n.text])), [query.data]);
  return { ...query, byId };
};

/** Сохранить заметку (пустой текст удаляет). Кэш заметок обновляется ответом сервера. */
export const useSaveNote = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, text }: { id: string; text: string }) => (await api.put<QuestionNote>(`/questions/${id}/note`, { text })).data,
    onSuccess: (note) => {
      qc.setQueryData<QuestionNote[]>(keys.notes, (old = []) => {
        const rest = old.filter((n) => n.question_id !== note.question_id);
        return note.text ? [note, ...rest] : rest;
      });
    },
  });
};

/** Цель на день и серия. Обновляется после каждой оценки (см. useSetMastery). */
export const useStreak = () => {
  const { isAuthenticated } = useAuth();
  return useQuery({
    queryKey: keys.streak,
    enabled: isAuthenticated,
    queryFn: async ({ signal }) => (await api.get<StudyStreak>('/me/streak', { signal })).data,
  });
};

export const useSetDailyGoal = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (goal: number | null) => (await api.put<StudyStreak>('/me/daily-goal', { daily_goal: goal })).data,
    onSuccess: (data) => qc.setQueryData(keys.streak, data),
  });
};

/** История оценок вопроса с баллами ИИ. */
export const useQuestionHistory = (questionId: string | undefined) => {
  const { isAuthenticated } = useAuth();
  return useQuery({
    queryKey: keys.history(questionId ?? ''),
    enabled: isAuthenticated && Boolean(questionId),
    queryFn: async ({ signal }) => (await api.get<{ items: QuestionAttempt[] }>(`/questions/${questionId}/history`, { signal })).data.items,
  });
};
