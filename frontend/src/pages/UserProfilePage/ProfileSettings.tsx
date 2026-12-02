import { useState } from 'react';
import { Alert, Box, Stack, Tab, Tabs } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/auth-context';
import type { User } from '../../types';
import { ProfileCard } from './common';
import { ProfileForm } from './ProfileForm';
import type { ProfileFormValues } from './ProfileForm';
import { SecurityPanel } from './SecurityPanel';

type SettingsTab = 'data' | 'security';

export const ProfileSettings = ({ user }: { user: User }) => {
  const navigate = useNavigate();
  const { updateProfile, logout, error: authError, clearError } = useAuth();
  const [tab, setTab] = useState<SettingsTab>('data');
  const [isSaving, setIsSaving] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [localError, setLocalError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const handleSave = async ({ firstName, lastName, avatarUrl }: ProfileFormValues) => {
    setLocalError('');
    setSuccessMessage('');
    clearError();

    if (!firstName.trim() || !lastName.trim()) {
      setLocalError('Имя и фамилия не могут быть пустыми');
      return;
    }
    if (firstName.trim().length < 2) {
      setLocalError('Имя должно содержать минимум 2 символа');
      return;
    }
    if (lastName.trim().length < 2) {
      setLocalError('Фамилия должна содержать минимум 2 символа');
      return;
    }

    try {
      setIsSaving(true);
      await updateProfile(firstName.trim(), lastName.trim(), avatarUrl.trim() || undefined);
      setSuccessMessage('Профиль успешно обновлён');
      setTimeout(() => setSuccessMessage(''), 3000);
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
      setLocalError(typeof detail === 'string' ? detail : 'Ошибка при обновлении профиля');
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = () => {
    setLocalError('');
  };

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await logout();
      navigate('/');
    } catch {
      // Текст ошибки уже записан в AuthContext и показывается ниже.
      setIsLoggingOut(false);
    }
  };

  const errorText = authError || localError;

  return (
    <ProfileCard sx={{ p: 0 }}>
      <Tabs
        value={tab}
        onChange={(_, value: SettingsTab) => setTab(value)}
        aria-label="Настройки профиля"
        sx={{ px: { xs: 1, sm: 2 } }}
      >
        <Tab value="data" label="Данные" />
        <Tab value="security" label="Безопасность" />
      </Tabs>

      <Box sx={{ p: { xs: 2, sm: 3 } }}>
        {(errorText || successMessage) && (
          <Stack spacing={1.5} sx={{ mb: 2.5 }}>
            {errorText && (
              <Alert
                severity="error"
                onClose={() => {
                  clearError();
                  setLocalError('');
                }}
              >
                {errorText}
              </Alert>
            )}
            {successMessage && (
              <Alert severity="success" onClose={() => setSuccessMessage('')}>
                {successMessage}
              </Alert>
            )}
          </Stack>
        )}

        {tab === 'data' ? (
          <ProfileForm
            // Пересоздаём форму, когда профиль в контексте изменился, чтобы поля совпадали с сохранёнными данными.
            key={`${user.id}|${user.first_name}|${user.last_name}|${user.avatar_url ?? ''}`}
            user={user}
            isSaving={isSaving}
            onSubmit={handleSave}
            onReset={handleReset}
          />
        ) : (
          <SecurityPanel user={user} isLoggingOut={isLoggingOut} onLogout={handleLogout} />
        )}
      </Box>
    </ProfileCard>
  );
};
