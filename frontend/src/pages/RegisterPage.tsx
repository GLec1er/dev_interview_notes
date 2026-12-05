import React, { useState, useCallback } from 'react';
import { useNavigate, Link as RouterLink } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Grid,
  IconButton,
  InputAdornment,
  LinearProgress,
  Link,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import type { TextFieldProps } from '@mui/material';
import { ArrowBack, Check, Close, Visibility, VisibilityOff } from '@mui/icons-material';
import { useAuth } from '../context/auth-context';
import { getApiErrorMessage } from '../lib/apiError';
import { useTokens } from '../theme/tokens';

interface PasswordRequirement {
  text: string;
  validator: (password: string) => boolean;
}

const PASSWORD_REQUIREMENTS: PasswordRequirement[] = [
  {
    text: 'Не менее 8 символов',
    validator: (pwd) => pwd.length >= 8,
  },
  {
    text: 'Содержит строчную букву',
    validator: (pwd) => /[a-z]/.test(pwd),
  },
  {
    text: 'Содержит заглавную букву',
    validator: (pwd) => /[A-Z]/.test(pwd),
  },
  {
    text: 'Содержит цифру',
    validator: (pwd) => /[0-9]/.test(pwd),
  },
  {
    text: 'Содержит особый символ',
    validator: (pwd) => /[!@#$%^&*()_+\-=[\]{}|;:,.<>?]/.test(pwd),
  },
];

const linkSx = { display: 'inline-flex', alignItems: 'center', minHeight: 36, fontWeight: 500 } as const;

type PasswordFieldProps = Omit<TextFieldProps, 'type' | 'slotProps'> & {
  visible: boolean;
  onToggle: () => void;
};

const PasswordField = ({ visible, onToggle, ...props }: PasswordFieldProps) => (
  <TextField
    {...props}
    fullWidth
    type={visible ? 'text' : 'password'}
    slotProps={{
      input: {
        endAdornment: (
          <InputAdornment position="end">
            <IconButton
              onClick={onToggle}
              edge="end"
              aria-label={visible ? 'Скрыть пароль' : 'Показать пароль'}
              sx={{ width: 36, height: 36 }}
            >
              {visible ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
            </IconButton>
          </InputAdornment>
        ),
      },
    }}
  />
);

export const RegisterPage: React.FC = () => {
  const navigate = useNavigate();
  const { c } = useTokens();
  const { register, error, clearError } = useAuth();
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    password: '',
    confirmPassword: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [localError, setLocalError] = useState('');

  const handleChange = useCallback((e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  }, []);

  const validateForm = useCallback((): boolean => {
    if (!formData.firstName || !formData.lastName || !formData.email || !formData.password) {
      setLocalError('Пожалуйста, заполните все обязательные поля');
      return false;
    }

    if (formData.password !== formData.confirmPassword) {
      setLocalError('Пароли не совпадают');
      return false;
    }

    for (const req of PASSWORD_REQUIREMENTS) {
      if (!req.validator(formData.password)) {
        setLocalError(`Пароль должен содержать: ${req.text}`);
        return false;
      }
    }

    return true;
  }, [formData]);

  const handleSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    clearError();

    if (!validateForm()) {
      return;
    }

    try {
      setIsLoading(true);
      await register(formData.email, formData.password, formData.firstName, formData.lastName);
      navigate('/', { replace: true });
    } catch (err: unknown) {
      console.error('Ошибка регистрации:', err);
      setLocalError(getApiErrorMessage(err, 'Регистрация не удалась. Пожалуйста, попробуйте еще раз.'));
    } finally {
      setIsLoading(false);
    }
  }, [formData, register, navigate, validateForm, clearError]);

  const metCount = PASSWORD_REQUIREMENTS.filter((req) => req.validator(formData.password)).length;
  const passwordStrength = (metCount / PASSWORD_REQUIREMENTS.length) * 100;
  const strength =
    passwordStrength < 40
      ? { label: 'Слабый', color: c.danger }
      : passwordStrength < 70
        ? { label: 'Средний', color: c.warning }
        : { label: 'Сильный', color: c.success };
  const passwordMatch = formData.password === formData.confirmPassword;
  const passwordError = Boolean(formData.confirmPassword) && !passwordMatch;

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
          Создайте аккаунт
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>
          Бесплатно. Откроется каталог вопросов, режим собеседования и роадмапы, а прогресс будет сохраняться.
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
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, sm: 6 }}>
            <TextField
              label="Имя"
              name="firstName"
              autoComplete="given-name"
              fullWidth
              value={formData.firstName}
              onChange={handleChange}
              disabled={isLoading}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <TextField
              label="Фамилия"
              name="lastName"
              autoComplete="family-name"
              fullWidth
              value={formData.lastName}
              onChange={handleChange}
              disabled={isLoading}
            />
          </Grid>
          <Grid size={12}>
            <TextField
              label="Электронная почта"
              type="email"
              name="email"
              autoComplete="email"
              fullWidth
              value={formData.email}
              onChange={handleChange}
              disabled={isLoading}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <PasswordField
              label="Пароль"
              name="password"
              autoComplete="new-password"
              value={formData.password}
              onChange={handleChange}
              disabled={isLoading}
              visible={showPassword}
              onToggle={() => setShowPassword((prev) => !prev)}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <PasswordField
              label="Повторите пароль"
              name="confirmPassword"
              autoComplete="new-password"
              value={formData.confirmPassword}
              onChange={handleChange}
              disabled={isLoading}
              visible={showConfirmPassword}
              onToggle={() => setShowConfirmPassword((prev) => !prev)}
              error={passwordError}
              helperText={passwordError ? 'Пароли не совпадают' : undefined}
            />
          </Grid>

          {(formData.password || formData.confirmPassword) && (
            <Grid size={12}>
              {formData.password && (
                <Box>
                  <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 0.75 }}>
                    <Typography variant="caption">Надёжность пароля</Typography>
                    <Typography variant="caption" sx={{ color: strength.color, fontWeight: 600 }}>
                      {strength.label}
                    </Typography>
                  </Stack>
                  <LinearProgress
                    variant="determinate"
                    value={passwordStrength}
                    aria-label="Надёжность пароля"
                    sx={{ height: 4, '& .MuiLinearProgress-bar': { backgroundColor: strength.color } }}
                  />
                  <Box
                    component="ul"
                    sx={{
                      listStyle: 'none',
                      p: 0,
                      m: 0,
                      mt: 1.25,
                      display: 'grid',
                      gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
                      rowGap: 0.5,
                      columnGap: 2,
                    }}
                  >
                    {PASSWORD_REQUIREMENTS.map((req) => {
                      const met = req.validator(formData.password);
                      return (
                        <Box component="li" key={req.text} sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                          {met ? (
                            <Check sx={{ fontSize: 14, color: c.success }} />
                          ) : (
                            <Close sx={{ fontSize: 14, color: c.textSubtle }} />
                          )}
                          <Typography variant="caption" sx={{ color: met ? c.text : c.textMuted }}>
                            {req.text}
                          </Typography>
                        </Box>
                      );
                    })}
                  </Box>
                </Box>
              )}
              {formData.confirmPassword && passwordMatch && (
                <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mt: formData.password ? 1 : 0 }}>
                  <Check sx={{ fontSize: 14, color: c.success }} />
                  <Typography variant="caption" sx={{ color: c.success }}>
                    Пароли совпадают
                  </Typography>
                </Stack>
              )}
            </Grid>
          )}

          <Grid size={12} sx={{ mt: 1 }}>
            <Button type="submit" variant="contained" size="large" fullWidth loading={isLoading}>
              Зарегистрироваться
            </Button>
          </Grid>
        </Grid>
      </Box>

      <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center' }}>
        Уже есть аккаунт?{' '}
        <Link component={RouterLink} to="/login" sx={linkSx}>
          Войти
        </Link>
      </Typography>
    </Stack>
  );
};
