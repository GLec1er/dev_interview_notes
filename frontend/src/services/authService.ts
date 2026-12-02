import api from './api';
import type { User, UserCreate, UserLogin, UserUpdate } from '../types';

export const authService = {
  async register(data: UserCreate): Promise<User> {
    const response = await api.post('/auth/register', data);
    return response.data;
  },

  async login(data: UserLogin): Promise<User> {
    const response = await api.post('/auth/login', data);
    return response.data;
  },

  async logout(): Promise<void> {
    await api.post('/auth/logout');
  },

  async getCurrentUser(signal?: AbortSignal): Promise<User> {
    const response = await api.get('/auth/me', { signal });
    return response.data;
  },

  async updateProfile(data: UserUpdate): Promise<User> {
    const response = await api.put('/auth/me', data);
    return response.data;
  },

  async refreshToken(): Promise<string> {
    const response = await api.post('/auth/refresh');
    return response.data;
  },

  async forgotPassword(email: string): Promise<{ message: string }> {
    const response = await api.post('/auth/forgot-password', { email });
    return response.data;
  },

  async resetPassword(token: string, newPassword: string): Promise<{ message: string }> {
    const response = await api.post('/auth/reset-password', { token, new_password: newPassword });
    return response.data;
  },
};
