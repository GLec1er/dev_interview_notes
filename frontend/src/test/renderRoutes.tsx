import { useState } from 'react';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import type { InitialEntry } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { ThemeProvider as MuiThemeProvider } from '@mui/material';
import { ThemeProvider } from '../context/ThemeContext';
import { darkTheme } from '../theme/muiTheme';
import { routes } from '../router';

/** Рендерит настоящее дерево маршрутов приложения в memory-роутере. */
export const renderRoutes = (entry: InitialEntry) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 } } });
  const router = createMemoryRouter(routes, { initialEntries: [entry] });
  const utils = render(
    <QueryClientProvider client={queryClient}>
    <ThemeProvider>
      <MuiThemeProvider theme={darkTheme}>
        <RouterProvider router={router} />
      </MuiThemeProvider>
    </ThemeProvider>
    </QueryClientProvider>,
  );
  return { router, queryClient, ...utils };
};

/** Обёртка с чистым QueryClient для тестов отдельных компонентов и провайдеров. */
export const TestQueryProvider = ({ children, client }: { children: React.ReactNode; client?: QueryClient }) => {
  const [qc] = useState(() => client ?? new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
};
