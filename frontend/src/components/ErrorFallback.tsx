import React from 'react';
import { Box, Button, Stack, Typography } from '@mui/material';
import type { FallbackProps } from 'react-error-boundary';

/** Fallback for the root ErrorBoundary: any render error shows this instead of a white screen. */
export const ErrorFallback: React.FC<FallbackProps> = ({ resetErrorBoundary }) => (
  <Box sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center', p: 3 }}>
    <Stack spacing={2} sx={{ maxWidth: 420, textAlign: 'center' }}>
      <Typography variant="h4" component="h1">
        Что-то пошло не так
      </Typography>
      <Typography variant="body2" color="text.secondary">
        Произошла непредвиденная ошибка. Попробуйте обновить страницу — если это повторяется, напишите нам.
      </Typography>
      <Stack direction="row" spacing={1} justifyContent="center">
        <Button variant="contained" onClick={() => window.location.reload()}>
          Обновить страницу
        </Button>
        <Button variant="outlined" onClick={resetErrorBoundary}>
          Попробовать снова
        </Button>
      </Stack>
    </Stack>
  </Box>
);
