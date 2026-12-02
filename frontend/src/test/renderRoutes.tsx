import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import type { InitialEntry } from 'react-router-dom';
import { render } from '@testing-library/react';
import { ThemeProvider as MuiThemeProvider } from '@mui/material';
import { ThemeProvider } from '../context/ThemeContext';
import { darkTheme } from '../theme/muiTheme';
import { routes } from '../router';

/** Рендерит настоящее дерево маршрутов приложения в memory-роутере. */
export const renderRoutes = (entry: InitialEntry) => {
  const router = createMemoryRouter(routes, { initialEntries: [entry] });
  const utils = render(
    <ThemeProvider>
      <MuiThemeProvider theme={darkTheme}>
        <RouterProvider router={router} />
      </MuiThemeProvider>
    </ThemeProvider>,
  );
  return { router, ...utils };
};
