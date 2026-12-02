import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { favoriteService } from '../services/favoriteService';
import type { FavoritesResponse } from '../types';
import { keys } from './keys';

export interface FavoritesFilters {
  page: number;
  limit: number;
  sort: string;
  dir: string;
  q: string;
  categoryId: string;
}

export const useFavorites = (filters: FavoritesFilters) =>
  useQuery({
    queryKey: keys.favorites(filters),
    placeholderData: keepPreviousData,
    queryFn: ({ signal }): Promise<FavoritesResponse> => favoriteService.getFavorites(filters.page, filters.limit, filters.sort, filters.dir, filters.q, filters.categoryId, signal),
  });
