import { useQueries, useQuery } from '@tanstack/react-query';
import { roadmapService } from '../services/roadmapService';

const MINUTE = 60_000;

export const useRoadmaps = () =>
  useQuery({ queryKey: ['roadmaps', 'list'], staleTime: 5 * MINUTE, queryFn: () => roadmapService.getAllRoadmaps() });

export const useProfessions = () =>
  useQuery({ queryKey: ['roadmaps', 'professions'], staleTime: 5 * MINUTE, queryFn: () => roadmapService.getProfessions() });

/** Детали открытых роадмапов (по одному запросу на slug, кэшируются). */
export const useRoadmapDetails = (slugs: string[]) =>
  useQueries({
    queries: slugs.map((slug) => ({
      queryKey: ['roadmaps', 'detail', slug],
      staleTime: 5 * MINUTE,
      queryFn: () => roadmapService.getRoadmapDetailBySlug(slug),
    })),
  });
