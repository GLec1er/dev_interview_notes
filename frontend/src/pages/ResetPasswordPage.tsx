import React, { useEffect, useState } from 'react';
import { Link as RouterLink, useNavigate, useSearchParams } from 'react-router-dom';
import { Alert, Box, Button, Link, Stack, TextField, Typography } from '@mui/material';
import { authService } from '../services/authService';
import { getApiErrorMessage } from '../lib/apiError';

export const ResetPasswordPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [token] = useState(() => searchParams.get('token') ?? '');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  // Don't leave the one-time token in the address bar / history / Referer.
  useEffect(() => {
    if (token) window.history.replaceState(null, '', window.location.pathname);
  }, [token]);

  const mismatch = confirm.length > 0 && password !== confirm;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirm) {
      setError('Пароли не совпадают');
      return;
    }
    setError('');
    setLoading(true);
    try {
      await authService.resetPassword(token, password);
      setDone(true);
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, 'Не удалось сменить пароль'));
    } finally {
      setLoading(false);
    }
  };

  if (!token) {
    return (
      <Stack spacing={3}>
        <Typography variant="h4" component="h1">
          Ссылка недействительна
        </Typography>
        <Typography variant="body2" color="text.secondary">
          В ссылке нет токена сброса пароля. Запросите новую ссылку.
        </Typography>
        <Button component={RouterLink} to="/forgot-password" variant="contained" size="large" fullWidth>
          Запросить ссылку
        </Button>
      </Stack>
    );
  }

  if (done) {
    return (
      <Stack spacing={3}>
        <Typography variant="h4" component="h1">
          Пароль изменён
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Теперь можно войти с новым паролем. Все прежние сессии завершены.
        </Typography>
        <Button variant="contained" size="large" fullWidth onClick={() => navigate('/login')}>
          Перейти ко входу
        </Button>
      </Stack>
    );
  }

  return (
    <Stack spacing={3}>
      <Box>
        <Typography variant="h4" component="h1">
          Новый пароль
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          Минимум 8 символов: строчная и заглавная буквы, цифра и спецсимвол
        </Typography>
      </Box>

      {error && (
        <Alert severity="error" onClose={() => setError('')}>
          {error}{' '}
          {error.toLowerCase().includes('token') && (
            <Link component={RouterLink} to="/forgot-password">
              Запросить новую ссылку
            </Link>
          )}
        </Alert>
      )}

      <Box component="form" onSubmit={handleSubmit}>
        <Stack spacing={2}>
          <TextField
            label="Новый пароль"
            type="password"
            autoComplete="new-password"
            required
            fullWidth
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={loading}
          />
          <TextField
            label="Повторите пароль"
            type="password"
            autoComplete="new-password"
            required
            fullWidth
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            error={mismatch}
            helperText={mismatch ? 'Пароли не совпадают' : undefined}
            disabled={loading}
          />
          <Button type="submit" variant="contained" size="large" fullWidth loading={loading} disabled={!password || !confirm}>
            Сохранить пароль
          </Button>
        </Stack>
      </Box>
    </Stack>
  );
};
