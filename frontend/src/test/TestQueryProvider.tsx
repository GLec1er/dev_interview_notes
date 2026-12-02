import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

/** Обёртка с чистым QueryClient для тестов отдельных компонентов и провайдеров. */
export const TestQueryProvider = ({ children, client }: { children: React.ReactNode; client?: QueryClient }) => {
  const [qc] = useState(() => client ?? new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
};
