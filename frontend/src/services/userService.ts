import api from './api';
import type { AdminUser, User, UserUpdate } from '../types';

export interface UserListResponse {
  items: AdminUser[];
  total: number;
}

export const userService = {
  async getUsers(
    pageNumber: number = 1,
    limit: number = 10,
    sortBy: string = 'created_at',
    sortDir: string = 'desc',
    options: { q?: string; signal?: AbortSignal; status?: string } = {},
  ): Promise<UserListResponse> {
    const params = new URLSearchParams();
    params.append('page_number', pageNumber.toString());
    params.append('limit', limit.toString());
    params.append('sort_by', sortBy);
    params.append('sort_dir', sortDir);
    if (options.q?.trim()) params.append('q', options.q.trim());
    if (options.status) params.append('status', options.status);

    const response = await api.get(`/users/?${params.toString()}`, { signal: options.signal });
    return response.data;
  },

  async getUser(userId: string): Promise<User> {
    const response = await api.get(`/users/${userId}`);
    return response.data;
  },

  async updateUser(userId: string, data: UserUpdate): Promise<User> {
    const response = await api.put(`/users/${userId}`, data);
    return response.data;
  },

  async deleteUser(userId: string): Promise<void> {
    await api.delete(`/users/${userId}`);
  },

  async toggleUserActive(userId: string, isActive: boolean): Promise<User> {
    const response = await api.patch(`/users/${userId}`, { is_active: isActive });
    return response.data;
  },
};
