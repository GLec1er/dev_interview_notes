import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import type { ReactNode } from 'react';
import { authService } from '../services/authService';
import type { User } from '../types';
import { AuthContext } from './auth-context';
import type { AuthContextType } from './auth-context';
import { isAxiosError } from 'axios';
import { getApiErrorMessage } from '../lib/apiError';
import { onSessionExpired } from '../services/api';
import Cookies from 'js-cookie';

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const userRef = useRef<User | null>(null);
  useEffect(() => {
    userRef.current = user;
  }, [user]);

  // Сессия истекла (refresh отклонён): сбрасываем пользователя. ProtectedRoute сам
  // перенаправит на /login с returnTo, а публичные страницы продолжат работать анонимно.
  useEffect(() => {
    onSessionExpired(() => {
      if (userRef.current) setUser(null);
    });
    return () => onSessionExpired(null);
  }, []);

  // Check if user is already logged in on mount
  useEffect(() => {
    const checkAuth = async () => {
      try {
        const currentUser = await authService.getCurrentUser();
        setUser(currentUser);
      } catch (error: unknown) {
        // Only set user to null if it's a 401 error
        // For other errors (like network issues), keep the user state as is
        if (isAxiosError(error) && error.response?.status === 401) {
          setUser(null);
        }
      } finally {
        setIsLoading(false);
      }
    };

    checkAuth();
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    try {
      setError(null);
      const userData = await authService.login({ email, password });
      setUser(userData);
    } catch (err: unknown) {
      const errorMessage = getApiErrorMessage(err, 'Login failed');
      setError(errorMessage);
      throw err;
    }
  }, []);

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
      setUser(userData);
    } catch (err: unknown) {
      const errorMessage = getApiErrorMessage(err, 'Registration failed');
      setError(errorMessage);
      throw err;
    }
  }, []);

  const logout = useCallback(async () => {
    setError(null);
    try {
      await authService.logout();
    } catch (err: unknown) {
      // Локальное состояние сбрасываем всегда: пользователь не должен «застрять» залогиненным
      console.warn('[auth] logout request failed:', getApiErrorMessage(err, 'Logout failed'));
    } finally {
      Cookies.remove('access_token');
      setUser(null);
    }
  }, []);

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
  }, []);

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
