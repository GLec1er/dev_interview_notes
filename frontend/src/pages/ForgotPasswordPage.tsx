import React, { useState } from 'react';
import { useNavigate, Link as RouterLink } from 'react-router-dom';
import { Alert, Box, Button, Link, Stack, TextField, Typography } from '@mui/material';
import { ArrowBack, CheckCircleOutline, InfoOutlined } from '@mui/icons-material';
import { authService } from '../services/authService';
import { radius, useTokens } from '../theme/tokens';

type ApiError = { response?: { data?: { detail?: string; message?: string } }; message?: string };

const linkSx = { display: 'inline-flex', alignItems: 'center', minHeight: 36, fontWeight: 500 } as const;

const HINTS = [
  'Проверьте папку «Спам», если письмо не пришло',
  'Используйте отправленный пароль для входа в систему',
];

const BackHome = () => (
  <Button
    component={RouterLink}
    to="/"
    size="small"
    startIcon={<ArrowBack fontSize="small" />}
    sx={{ ml: -1.25, mb: 2, minHeight: 36 }}
  >
    На главную
  </Button>
);

export const ForgotPasswordPage: React.FC = () => {
  const navigate = useNavigate();
  const { c } = useTokens();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [responseData, setResponseData] = useState<{ message: string; email: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const response = await authService.forgotPassword(email);
      setResponseData(response);
      setSuccess(true);
      setEmail('');

      setTimeout(() => {
        navigate('/login');
      }, 5000);
    } catch (err: unknown) {
      const apiError = err as ApiError;
      const errorMessage =
        apiError.response?.data?.detail ||
        apiError.response?.data?.message ||
        apiError.message ||
        'Ошибка при восстановлении пароля';
      setError(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  const handleBackToLogin = () => {
    navigate('/login');
  };

  if (success) {
    return (
      <Stack spacing={3}>
        <Box>
          <BackHome />
          <Box
            sx={{
              width: 40,
              height: 40,
              mb: 2,
              display: 'grid',
              placeItems: 'center',
              borderRadius: `${radius.md}px`,
              border: `1px solid ${c.border}`,
              bgcolor: c.successSoft,
              color: c.success,
            }}
          >
            <CheckCircleOutline fontSize="small" />
          </Box>
          <Typography variant="h4" component="h1">
            Проверьте почту
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {responseData?.message || 'Успешно отправлено!'}
          </Typography>
        </Box>

        <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
          Новый пароль был отправлен на ваш email адрес:{' '}
          <Box component="span" sx={{ fontWeight: 600, color: 'text.primary' }}>
            {email || responseData?.email}
          </Box>
        </Typography>

        <Stack component="ul" spacing={0.75} sx={{ listStyle: 'none', p: 0, m: 0 }}>
          {HINTS.map((hint) => (
            <Stack component="li" key={hint} direction="row" spacing={1} alignItems="flex-start">
              <InfoOutlined sx={{ fontSize: 16, mt: '2px', color: c.textSubtle }} />
              <Typography variant="body2" color="text.secondary">
                {hint}
              </Typography>
            </Stack>
          ))}
        </Stack>

        <Box sx={{ pt: 3, borderTop: `1px solid ${c.border}` }}>
          <Typography variant="caption" component="p" sx={{ mb: 1.5 }}>
            Перенаправление на страницу входа через 5 секунд…
          </Typography>
          <Button variant="contained" size="large" fullWidth onClick={handleBackToLogin}>
            Вернуться к входу
          </Button>
        </Box>
      </Stack>
    );
  }

  return (
    <Stack spacing={3}>
      <Box>
        <BackHome />
        <Typography variant="h4" component="h1">
          Восстановление пароля
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          Введите email из регистрации — мы отправим на него новый пароль
        </Typography>
      </Box>

      {error && (
        <Alert severity="error" onClose={() => setError('')}>
          {error}
        </Alert>
      )}

      <Box component="form" onSubmit={handleSubmit}>
        <Stack spacing={2}>
          <TextField
            label="Электронная почта"
            type="email"
            autoComplete="email"
            required
            fullWidth
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={loading}
          />
          <Button type="submit" variant="contained" size="large" fullWidth loading={loading} disabled={!email}>
            Восстановить пароль
          </Button>
        </Stack>
      </Box>

      <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center' }}>
        Вспомнили пароль?{' '}
        <Link component={RouterLink} to="/login" sx={linkSx}>
          Войти
        </Link>
      </Typography>
    </Stack>
  );
};
