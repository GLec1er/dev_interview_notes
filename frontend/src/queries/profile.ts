import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../context/auth-context';
import { questionCompletionService } from '../services/questionCompletionService';
import { keys } from './keys';

/** Прогресс по категориям; ключ внутри keys.stats, поэтому сбрасывается вместе со сводкой. */
export const useCompletionStatsByCategory = () => {
  const { isAuthenticated } = useAuth();
  return useQuery({
    queryKey: [...keys.stats, 'by-category'],
    enabled: isAuthenticated,
    queryFn: async () => (await questionCompletionService.getCompletionStatsByCategory()).items ?? [],
  });
};
