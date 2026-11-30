import { useState } from 'react';
import type { FormEvent } from 'react';
import { Box, Button, CircularProgress, Grid, Stack, TextField } from '@mui/material';
import type { User } from '../../types';

export interface ProfileFormValues {
  firstName: string;
  lastName: string;
  avatarUrl: string;
}

interface ProfileFormProps {
  user: User;
  isSaving: boolean;
  onSubmit: (values: ProfileFormValues) => void;
  onReset: () => void;
}

export const ProfileForm = ({ user, isSaving, onSubmit, onReset }: ProfileFormProps) => {
  const [firstName, setFirstName] = useState(user.first_name || '');
  const [lastName, setLastName] = useState(user.last_name || '');
  const [avatarUrl, setAvatarUrl] = useState(user.avatar_url || '');

  const isDirty =
    firstName !== (user.first_name || '') ||
    lastName !== (user.last_name || '') ||
    avatarUrl !== (user.avatar_url || '');

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit({ firstName, lastName, avatarUrl });
  };

  const handleReset = () => {
    setFirstName(user.first_name || '');
    setLastName(user.last_name || '');
    setAvatarUrl(user.avatar_url || '');
    onReset();
  };

  return (
    <Box component="form" noValidate onSubmit={handleSubmit}>
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, sm: 6 }}>
          <TextField
            label="Имя"
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            disabled={isSaving}
            autoComplete="given-name"
            fullWidth
            required
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 6 }}>
          <TextField
            label="Фамилия"
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
            disabled={isSaving}
            autoComplete="family-name"
            fullWidth
            required
          />
        </Grid>
        <Grid size={12}>
          <TextField
            label="Email"
            value={user.email}
            fullWidth
            helperText="Email нельзя изменить"
            slotProps={{ input: { readOnly: true } }}
            disabled
          />
        </Grid>
        <Grid size={12}>
          <TextField
            label="Ссылка на аватар"
            value={avatarUrl}
            onChange={(e) => setAvatarUrl(e.target.value)}
            disabled={isSaving}
            placeholder="https://example.com/avatar.png"
            helperText="Необязательно. Если поле пустое, вместо фото показываются инициалы."
            fullWidth
            slotProps={{ htmlInput: { inputMode: 'url' } }}
          />
        </Grid>
      </Grid>

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mt: 3 }}>
        <Button
          type="submit"
          variant="contained"
          disabled={isSaving || !isDirty}
          startIcon={isSaving ? <CircularProgress size={14} color="inherit" /> : undefined}
          sx={{ minHeight: 36 }}
        >
          {isSaving ? 'Сохранение…' : 'Сохранить изменения'}
        </Button>
        <Button variant="outlined" onClick={handleReset} disabled={isSaving || !isDirty} sx={{ minHeight: 36 }}>
          Отменить
        </Button>
      </Stack>
    </Box>
  );
};
