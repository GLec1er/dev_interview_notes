import React from 'react';
import { isRouteErrorResponse, useRouteError } from 'react-router-dom';
import { Box, Button, Stack, Typography } from '@mui/material';

const isChunkError = (error: unknown): boolean =>
  error instanceof Error &&
  /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(
    error.message,
  );

/** errorElement для маршрутов: ошибка рендера/загрузчика или недоступный чанк после деплоя. */
export const RouteError: React.FC<{ fullPage?: boolean }> = ({ fullPage }) => {
  const error = useRouteError();
  const chunk = isChunkError(error);
  const status = isRouteErrorResponse(error) ? error.status : undefined;

  if (import.meta.env.DEV) console.error('[route error]', error);

  return (
    <Box sx={{ minHeight: fullPage ? '100vh' : '50vh', display: 'grid', placeItems: 'center', p: 3 }} role="alert">
      <Stack spacing={2} sx={{ maxWidth: 420, textAlign: 'center' }}>
        <Typography variant="h4" component="h1">
          {chunk ? 'Вышла новая версия сайта' : status === 404 ? 'Страница не найдена' : 'Что-то пошло не так'}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {chunk
            ? 'Обновите страницу, чтобы загрузить актуальную версию.'
            : 'Произошла непредвиденная ошибка. Попробуйте обновить страницу — если это повторяется, напишите нам.'}
        </Typography>
        <Stack direction="row" spacing={1} justifyContent="center">
          <Button variant="contained" onClick={() => window.location.reload()}>
            Обновить страницу
          </Button>
          <Button variant="outlined" href="/">
            На главную
          </Button>
        </Stack>
      </Stack>
    </Box>
  );
};
