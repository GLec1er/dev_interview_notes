import React, { useState, useCallback, useRef, useEffect } from 'react';
import { useLocation, useNavigate, Link as RouterLink } from 'react-router-dom';
import { Alert, Box, Button, IconButton, InputAdornment, Link, Stack, TextField, Typography } from '@mui/material';
import { ArrowBack, Visibility, VisibilityOff } from '@mui/icons-material';
import { MFA_REQUIRED, useAuth } from '../context/auth-context';
import { getApiErrorMessage } from '../lib/apiError';
import { safeReturnTo } from '../lib/returnTo';

const linkSx = { display: 'inline-flex', alignItems: 'center', minHeight: 36, fontWeight: 500 } as const;

/** Ответы бэкенда на английском → понятный текст */
const LOGIN_ERRORS: Record<string, string> = {
  'Invalid credentials': 'Неверный email или пароль',
  'Invalid otp code': 'Неверный код из приложения. Проверьте время на телефоне и попробуйте следующий код',
};

const loginErrorText = (message: string) => {
  if (LOGIN_ERRORS[message]) return LOGIN_ERRORS[message];
  const locked = /Account locked for (\d+) minutes|Try again in (\d+) minutes/.exec(message);
  if (locked) return `Слишком много неудачных попыток. Аккаунт временно заблокирован на ${locked[1] ?? locked[2]} мин.`;
  return message;
};

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const returnTo = safeReturnTo(useLocation().state?.returnTo);
  const { login, error, clearError } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [localError, setLocalError] = useState('');
  const [mfaStep, setMfaStep] = useState(false);
  const [otp, setOtp] = useState('');
  const otpRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (mfaStep) otpRef.current?.focus();
  }, [mfaStep]);

  const handleSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    clearError();

    if (!email || !password) {
      setLocalError('Пожалуйста, заполните все поля');
      return;
    }
    if (mfaStep && otp.replace(/\s/g, '').length !== 6) {
      setLocalError('Введите 6-значный код из приложения-аутентификатора');
      return;
    }

    try {
      setIsLoading(true);
      await login(email, password, mfaStep ? otp.replace(/\s/g, '') : undefined);
      navigate(returnTo, { replace: true });
    } catch (err: unknown) {
      const message = getApiErrorMessage(err, 'Вход в систему не удался. Пожалуйста, проверьте свои учетные данные.');
      if (message === MFA_REQUIRED) {
        clearError();
        setMfaStep(true);
        return;
      }
      if (mfaStep) setOtp('');
      clearError();
      setLocalError(loginErrorText(message));
    } finally {
      setIsLoading(false);
    }
  }, [email, password, otp, mfaStep, login, navigate, clearError, returnTo]);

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
          С возвращением
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>
          Войдите, чтобы продолжить подготовку.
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
            onChange={(e) => {
              setEmail(e.target.value);
              setMfaStep(false);
            }}
            disabled={isLoading}
          />

          <Box>
            <TextField
              label="Пароль"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              fullWidth
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setMfaStep(false);
              }}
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

          {mfaStep && (
            <TextField
              label="Код из приложения"
              helperText="Включена двухфакторная защита: введите 6 цифр из Google Authenticator, 1Password или аналога"
              inputRef={otpRef}
              autoComplete="one-time-code"
              fullWidth
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/[^\d\s]/g, '').slice(0, 7))}
              disabled={isLoading}
              slotProps={{ htmlInput: { inputMode: 'numeric', 'aria-label': 'Код из приложения' } }}
            />
          )}

          <Button type="submit" variant="contained" size="large" fullWidth loading={isLoading}>
            {mfaStep ? 'Подтвердить' : 'Войти'}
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
