import apiClient from './api';

export type FeedbackType = 'suggestion' | 'bug' | 'content' | 'general';

export interface FeedbackData {
  feedbackType: FeedbackType;
  message: string;
  /** Необязательная тема; пустая — сервер возьмёт начало сообщения. */
  subject?: string;
  /** Оценка сервиса 1..5. */
  rating?: number | null;
  /** Путь страницы, с которой открыта форма. */
  page?: string;
}

class FeedbackService {
  async sendFeedback(data: FeedbackData): Promise<void> {
    const formData = new FormData();
    formData.append('feedback_type', data.feedbackType);
    formData.append('message', data.message);
    if (data.subject?.trim()) formData.append('subject', data.subject.trim());
    if (data.rating) formData.append('rating', String(data.rating));
    if (data.page) formData.append('page', data.page.slice(0, 300));

    await apiClient.post('/users/feedback', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
  }
}

export const feedbackService = new FeedbackService();
