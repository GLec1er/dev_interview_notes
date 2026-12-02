import { useQuery } from '@tanstack/react-query';
import { homeService } from '../services/homeService';

export const useHome = () =>
  useQuery({
    queryKey: ['home'],
    staleTime: 60_000,
    queryFn: ({ signal }) => homeService.getHome(signal),
  });
