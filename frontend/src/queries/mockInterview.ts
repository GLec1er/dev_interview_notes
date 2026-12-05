import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../services/api';
import type { MockAnswerUpdate, MockGrade, MockInterview, MockPreview, MockQuestion, MockReport, MockSummary, TimerMode } from '../types';
import { keys } from './keys';

/** Состав собеседования по грейду до старта: свои вопросы компании и похожие из банка. */
export const useMockPreview = (companyId: string | undefined, grade: MockGrade) =>
  useQuery({
    queryKey: keys.mock.preview(companyId ?? '', grade),
    enabled: Boolean(companyId),
    staleTime: 60_000,
    queryFn: async ({ signal }): Promise<MockPreview> =>
      (await api.get<MockPreview>(`/companies/${companyId}/mock-interviews/preview`, { signal, params: { grade } })).data,
  });

/** История собеседований по компании, новые сверху. */
export const useMockHistory = (companyId: string | undefined, enabled = true) =>
  useQuery({
    queryKey: keys.mock.history(companyId ?? ''),
    enabled: Boolean(companyId) && enabled,
    queryFn: async ({ signal }): Promise<MockSummary[]> => (await api.get<MockSummary[]>(`/companies/${companyId}/mock-interviews`, { signal })).data,
  });

export const useCreateMock = (companyId: string | undefined) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: { grade: MockGrade; timer_mode: TimerMode; follow_ups: boolean }): Promise<MockInterview> =>
      (await api.post<MockInterview>(`/companies/${companyId}/mock-interviews`, body)).data,
    onSuccess: (mock) => {
      qc.setQueryData(keys.mock.one(mock.id), mock);
      void qc.invalidateQueries({ queryKey: keys.mock.history(companyId ?? '') });
    },
  });
};

export const useMockInterview = (id: string | undefined) =>
  useQuery({
    queryKey: keys.mock.one(id ?? ''),
    enabled: Boolean(id),
    queryFn: async ({ signal }): Promise<MockInterview> => (await api.get<MockInterview>(`/mock-interviews/${id}`, { signal })).data,
  });

export const saveMockAnswer = async (id: string, questionId: string, body: MockAnswerUpdate): Promise<MockQuestion> =>
  (await api.put<MockQuestion>(`/mock-interviews/${id}/questions/${questionId}`, body)).data;

export const useExtendMock = (id: string | undefined) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<MockInterview> => (await api.post<MockInterview>(`/mock-interviews/${id}/extend`)).data,
    onSuccess: (mock) => qc.setQueryData(keys.mock.one(mock.id), mock),
  });
};

export const useFinishMock = (id: string | undefined) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<MockReport> => (await api.post<MockReport>(`/mock-interviews/${id}/finish`)).data,
    onSuccess: (report) => {
      qc.setQueryData(keys.mock.report(report.interview.id), report);
      qc.setQueryData(keys.mock.one(report.interview.id), report.interview);
      void qc.invalidateQueries({ queryKey: keys.mock.history(report.interview.company_id) });
    },
  });
};

export const useMockReport = (id: string | undefined) =>
  useQuery({
    queryKey: keys.mock.report(id ?? ''),
    enabled: Boolean(id),
    queryFn: async ({ signal }): Promise<MockReport> => (await api.get<MockReport>(`/mock-interviews/${id}/report`, { signal })).data,
  });
