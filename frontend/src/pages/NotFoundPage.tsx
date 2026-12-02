import React from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Button, Container, Stack, Typography } from '@mui/material';

export const NotFoundPage: React.FC = () => (
  <Container maxWidth="sm" sx={{ py: 10 }}>
    <Stack spacing={2} alignItems="flex-start">
      <Typography variant="overline" color="text.secondary">
        404
      </Typography>
      <Typography variant="h3" component="h1">
        Страница не найдена
      </Typography>
      <Typography color="text.secondary">
        Такой страницы нет или она была перемещена. Проверьте адрес или вернитесь на главную.
      </Typography>
      <Stack direction="row" spacing={1}>
        <Button component={RouterLink} to="/" variant="contained">
          На главную
        </Button>
        <Button component={RouterLink} to="/questions" variant="outlined">
          К вопросам
        </Button>
      </Stack>
    </Stack>
  </Container>
);
