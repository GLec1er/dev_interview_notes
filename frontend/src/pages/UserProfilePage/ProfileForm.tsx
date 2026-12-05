import { useState } from 'react';
import type { FormEvent } from 'react';
import { Box, Button, CircularProgress, Grid, Stack, TextField } from '@mui/material';
import type { User } from '../../types';

export interface ProfileFormValues {
  firstName: string;
  lastName: string;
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

  const isDirty = firstName !== (user.first_name || '') || lastName !== (user.last_name || '');

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit({ firstName, lastName });
  };

  const handleReset = () => {
    setFirstName(user.first_name || '');
    setLastName(user.last_name || '');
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
        <Grid size={{ xs: 12, md: 6 }}>
          <TextField
            label="Email"
            value={user.email}
            fullWidth
            helperText="Email нельзя изменить. Фото меняется кнопкой с камерой в шапке профиля"
            slotProps={{ input: { readOnly: true } }}
            disabled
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
