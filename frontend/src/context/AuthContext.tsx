import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { keys } from '../queries/keys';
import { resetUserData } from '../lib/queryClient';
import type { ReactNode } from 'react';
import { authService } from '../services/authService';
import type { User } from '../types';
import { AuthContext, MFA_REQUIRED } from './auth-context';
import type { AuthContextType } from './auth-context';
import { isAxiosError } from 'axios';
import { getApiErrorMessage } from '../lib/apiError';
import { onSessionExpired } from '../services/api';

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);

  // /auth/me идёт параллельно с данными страниц. 401 — штатно «аноним»;
  // при сетевой ошибке остаётся предыдущее значение пользователя (кэш не затирается).
  const meQuery = useQuery({
    queryKey: keys.me,
    staleTime: Infinity,
    retry: (count, err) => !(isAxiosError(err) && err.response) && count < 1,
    queryFn: async ({ signal }): Promise<User | null> => {
      try {
        return await authService.getCurrentUser(signal);
      } catch (err: unknown) {
        if (isAxiosError(err) && err.response?.status === 401) return null;
        throw err;
      }
    },
  });
  const user = meQuery.data ?? null;
  const isLoading = meQuery.isPending;

  const setUser = useCallback((next: User | null) => qc.setQueryData(keys.me, next), [qc]);

  // Сессия истекла (refresh отклонён): чистим весь кэш (данные прошлого пользователя) и выставляем анонима.
  // ProtectedRoute сам перенаправит на /login с returnTo, а публичные страницы продолжат работать анонимно.
  useEffect(() => {
    onSessionExpired(() => {
      resetUserData(qc, keys.me, null);
    });
    return () => onSessionExpired(null);
  }, [qc]);

  const login = useCallback(async (email: string, password: string, otpCode?: string) => {
    try {
      setError(null);
      const userData = await authService.login(otpCode ? { email, password, otp_code: otpCode } : { email, password });
      resetUserData(qc, keys.me, userData);
    } catch (err: unknown) {
      const errorMessage = getApiErrorMessage(err, 'Login failed');
      // Второй шаг входа (код 2FA) — не ошибка: страница входа покажет поле для кода
      if (errorMessage !== MFA_REQUIRED) setError(errorMessage);
      throw err;
    }
  }, [qc]);

  const register = useCallback(async (email: string, password: string, firstName: string, lastName: string) => {
    try {
      setError(null);
      // Register the user
      await authService.register({
        email,
        password,
        first_name: firstName,
        last_name: lastName,
      });
      
      // Automatically log in after registration
      const userData = await authService.login({ email, password });
      resetUserData(qc, keys.me, userData);
    } catch (err: unknown) {
      const errorMessage = getApiErrorMessage(err, 'Registration failed');
      setError(errorMessage);
      throw err;
    }
  }, [qc]);

  const logout = useCallback(async () => {
    setError(null);
    try {
      await authService.logout();
    } catch (err: unknown) {
      // Локальное состояние сбрасываем всегда: пользователь не должен «застрять» залогиненным
      console.warn('[auth] logout request failed:', getApiErrorMessage(err, 'Logout failed'));
    } finally {
      // Куки httpOnly: их удаляет бэкенд в ответе на /auth/logout
      resetUserData(qc, keys.me, null);
    }
  }, [qc]);

  const updateProfile = useCallback(async (firstName?: string, lastName?: string, avatarUrl?: string | null) => {
    try {
      setError(null);
      const updatedUser = await authService.updateProfile({
        first_name: firstName,
        last_name: lastName,
        avatar_url: avatarUrl,
      });
      setUser(updatedUser);
    } catch (err: unknown) {
      const errorMessage = getApiErrorMessage(err, 'Profile update failed');
      setError(errorMessage);
      throw err;
    }
  }, [setUser]);

  const clearError = useCallback(() => setError(null), []);

  const value = useMemo<AuthContextType>(
    () => ({
      user,
      isLoading,
      isAuthenticated: !!user,
      login,
      register,
      logout,
      updateProfile,
      error,
      clearError,
    }),
    [user, isLoading, error, login, register, logout, updateProfile, clearError],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
