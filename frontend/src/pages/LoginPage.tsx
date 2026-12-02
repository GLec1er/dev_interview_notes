import React, { useState, useCallback } from 'react';
import { useLocation, useNavigate, Link as RouterLink } from 'react-router-dom';
import { Alert, Box, Button, IconButton, InputAdornment, Link, Stack, TextField, Typography } from '@mui/material';
import { ArrowBack, Visibility, VisibilityOff } from '@mui/icons-material';
import { useAuth } from '../context/AuthContext';

type ApiError = { response?: { data?: { detail?: string } } };

const linkSx = { display: 'inline-flex', alignItems: 'center', minHeight: 36, fontWeight: 500 } as const;

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const candidate = useLocation().state?.returnTo;
  const returnTo = typeof candidate === 'string' && candidate.startsWith('/') &&
    !candidate.startsWith('//') && !candidate.includes('\\')
    ? candidate
    : '/';
  const { login, error, clearError } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [localError, setLocalError] = useState('');

  const handleSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    clearError();

    if (!email || !password) {
      setLocalError('Пожалуйста, заполните все поля');
      return;
    }

    try {
      setIsLoading(true);
      await login(email, password);
      navigate(returnTo, { replace: true });
    } catch (err: unknown) {
      setLocalError(
        (err as ApiError).response?.data?.detail ||
          'Вход в систему не удался. Пожалуйста, проверьте свои учетные данные.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [email, password, login, navigate, clearError, returnTo]);

  const handleShowPassword = useCallback(() => {
    setShowPassword((prev) => !prev);
  }, []);

  return (
    <Stack spacing={3}>
      <Box>
        <Button
          component={RouterLink}
          to="/"
          size="small"
          startIcon={<ArrowBack fontSize="small" />}
          sx={{ ml: -1.25, mb: 2, minHeight: 36 }}
        >
          На главную
        </Button>
        <Typography variant="h4" component="h1">
          Вход
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          Войдите в свой аккаунт InterviewBox
        </Typography>
      </Box>

      {(error || localError) && (
        <Alert
          severity="error"
          onClose={() => {
            clearError();
            setLocalError('');
          }}
        >
          {error || localError}
        </Alert>
      )}

      <Box component="form" onSubmit={handleSubmit}>
        <Stack spacing={2}>
          <TextField
            label="Электронная почта"
            type="email"
            autoComplete="email"
            fullWidth
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={isLoading}
          />

          <Box>
            <TextField
              label="Пароль"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              fullWidth
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={isLoading}
              slotProps={{
                input: {
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton
                        onClick={handleShowPassword}
                        edge="end"
                        aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
                        sx={{ width: 36, height: 36 }}
                      >
                        {showPassword ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
                      </IconButton>
                    </InputAdornment>
                  ),
                },
              }}
            />
            <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 0.5 }}>
              <Link component={RouterLink} to="/forgot-password" variant="body2" sx={linkSx}>
                Забыли пароль?
              </Link>
            </Box>
          </Box>

          <Button type="submit" variant="contained" size="large" fullWidth loading={isLoading}>
            Войти
          </Button>
        </Stack>
      </Box>

      <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center' }}>
        Нет аккаунта?{' '}
        <Link component={RouterLink} to="/register" sx={linkSx}>
          Зарегистрироваться
        </Link>
      </Typography>
    </Stack>
  );
};
