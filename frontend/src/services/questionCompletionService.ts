import api from './api';
import type { MasteryLevel } from '../types';

export interface CompletionResponse {
  success: boolean;
  message: string;
  question_id: string;
  user_id?: string;
}

export const questionCompletionService = {
  async markQuestionComplete(questionId: string): Promise<CompletionResponse> {
    const response = await api.post(`/questions/${questionId}/complete`);
    return response.data;
  },

  async unmarkQuestionComplete(questionId: string): Promise<CompletionResponse> {
    const response = await api.delete(`/questions/${questionId}/complete`);
    return response.data;
  },

  async setMastery(
    questionId: string,
    level: MasteryLevel | null,
    hints = 0,
  ): Promise<{ question_id: string; level: MasteryLevel | null; next_review_at?: string | null }> {
    const response = await api.put(`/questions/${questionId}/mastery`, hints ? { level, hints } : { level });
    return response.data;
  },

  async isQuestionCompleted(questionId: string): Promise<{ question_id: string; is_completed: boolean }> {
    const response = await api.get(`/questions/${questionId}/is-completed`);
    return response.data;
  },

  async getCompletionStats(): Promise<{
    total: number;
    total_completed: number;
    total_partial: number;
    total_failed: number;
    total_easy: number;
    easy_completed: number;
    total_medium: number;
    medium_completed: number;
    total_hard: number;
    hard_completed: number;
    overall_percentage: number;
    /** Готовность, %: оценки с учётом забывания после срока повторения. */
    readiness?: number;
    /** Сколько вопросов пора повторить сегодня. */
    due_count?: number;
  }> {
    const response = await api.get('/questions/completion/stats');
    return response.data;
  },

  async getCompletionStatsByCategory(): Promise<{
    items: Array<{
      category_id: string;
      category_name: string;
      category_slug?: string | null;
      completed_count: number;
      partial_count?: number;
      failed_count?: number;
      total_count: number;
      percentage: number;
      readiness?: number;
      due_count?: number;
    }>;
  }> {
    const response = await api.get('/questions/completion/stats-by-category');
    return response.data;
  },
};
