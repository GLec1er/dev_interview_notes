import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../services/api';
import type { AdminPayment, AdminSubscription, JobsMode, Payment, Plan, PlanUpdate, Subscription } from '../types';
import { keys } from './keys';

export const usePlans = (enabled: boolean) =>
  useQuery({
    queryKey: keys.billing.plans,
    enabled,
    staleTime: 60_000,
    queryFn: async ({ signal }) => (await api.get<Plan[]>('/billing/plans', { signal })).data,
  });

export const useMyPayments = (enabled: boolean) =>
  useQuery({
    queryKey: keys.billing.payments,
    enabled,
    queryFn: async ({ signal }) => (await api.get<Payment[]>('/billing/payments', { signal })).data,
  });

export const usePayment = (id: string | undefined) =>
  useQuery({
    queryKey: keys.billing.payment(id ?? ''),
    enabled: !!id,
    retry: false,
    queryFn: async ({ signal }) => (await api.get<Payment>(`/billing/payments/${id}`, { signal })).data,
  });

/** После любой операции с оплатой обновляем доступ (шапка, разделы) и историю платежей. */
const useInvalidateBilling = () => {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: keys.access }),
      qc.invalidateQueries({ queryKey: keys.billing.all }),
      qc.invalidateQueries({ queryKey: keys.admin('billing') }),
    ]);
};

export const useCheckout = () => {
  const invalidate = useInvalidateBilling();
  return useMutation({
    mutationFn: async (planCode: string) => (await api.post<Payment>('/billing/checkout', { plan_code: planCode })).data,
    onSettled: invalidate,
  });
};

export const useCompleteMockPayment = () => {
  const invalidate = useInvalidateBilling();
  return useMutation({
    mutationFn: async ({ id, outcome }: { id: string; outcome: 'succeeded' | 'canceled' }) =>
      (await api.post<Payment>(`/billing/payments/${id}/mock-complete`, { outcome })).data,
    onSettled: invalidate,
  });
};

export const useSubscriptionAction = () => {
  const invalidate = useInvalidateBilling();
  return useMutation({
    mutationFn: async (action: 'cancel' | 'resume') => (await api.post<Subscription>(`/billing/subscription/${action}`)).data,
    onSettled: invalidate,
  });
};

// ==================== Админка ====================

export const useAdminSubscriptions = () =>
  useQuery({
    queryKey: keys.admin('billing', { list: 'subscriptions' }),
    queryFn: async ({ signal }) =>
      (await api.get<{ items: AdminSubscription[]; total: number }>('/admin/billing/subscriptions', { params: { limit: 100 }, signal })).data,
  });

export const useAdminPayments = () =>
  useQuery({
    queryKey: keys.admin('billing', { list: 'payments' }),
    queryFn: async ({ signal }) =>
      (await api.get<{ items: AdminPayment[]; total: number }>('/admin/billing/payments', { params: { limit: 100 }, signal })).data,
  });

export const useAdminPlans = () =>
  useQuery({
    queryKey: keys.admin('billing', { list: 'plans' }),
    queryFn: async ({ signal }) => (await api.get<Plan[]>('/admin/billing/plans', { signal })).data,
  });

export const useFeatureAccess = () =>
  useQuery({
    queryKey: keys.admin('billing', { list: 'feature-access' }),
    queryFn: async ({ signal }) => (await api.get<{ jobs_mode: JobsMode; updated_at: string | null }>('/admin/feature-access', { signal })).data,
  });

export const useSetFeatureAccess = () => {
  const invalidate = useInvalidateBilling();
  return useMutation({
    mutationFn: async (jobsMode: JobsMode) => (await api.put('/admin/feature-access', { jobs_mode: jobsMode })).data,
    onSettled: invalidate,
  });
};

export const useGrantSubscription = () => {
  const invalidate = useInvalidateBilling();
  return useMutation({
    mutationFn: async (data: { email: string; plan_code: string; days: number }) =>
      (await api.post<AdminSubscription>('/admin/billing/subscriptions', data)).data,
    onSettled: invalidate,
  });
};

export const useRevokeSubscription = () => {
  const invalidate = useInvalidateBilling();
  return useMutation({
    mutationFn: async (id: string) => (await api.post<Subscription>(`/admin/billing/subscriptions/${id}/revoke`)).data,
    onSettled: invalidate,
  });
};

export const useUpdatePlan = () => {
  const invalidate = useInvalidateBilling();
  return useMutation({
    mutationFn: async ({ code, data }: { code: string; data: PlanUpdate }) => (await api.patch<Plan>(`/admin/billing/plans/${code}`, data)).data,
    onSettled: invalidate,
  });
};
