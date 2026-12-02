import type { Dispatch, SetStateAction } from 'react';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Grid,
  MenuItem,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import { fonts, radius, useTokens } from '../../../theme/tokens';

export interface UserFormData {
  first_name: string;
  last_name: string;
  email: string;
  avatar_url: string;
  is_active: boolean;
  is_admin: boolean;
  last_login: string;
  role: 'user' | 'admin';
  email_verified: boolean;
}

export interface UserMeta {
  id: string;
  created?: string;
  updated?: string;
}

const USER_ROLES = [
  { value: 'user', label: 'Пользователь' },
  { value: 'admin', label: 'Администратор' },
];

interface UserDialogProps {
  open: boolean;
  meta: UserMeta | null;
  /** Редактируется текущий пользователь: роль, админство и блокировка недоступны. */
  isSelf?: boolean;
  formData: UserFormData;
  setFormData: Dispatch<SetStateAction<UserFormData>>;
  error: string | null;
  onClearError: () => void;
  saving: boolean;
  onSave: () => void;
  onClose: () => void;
}

const SectionTitle = ({ children }: { children: string }) => (
  <Typography variant="overline" color="text.secondary" sx={{ display: 'block', mb: 1.5, lineHeight: 1.5 }}>
    {children}
  </Typography>
);

export const UserDialog = ({
  open,
  meta,
  isSelf = false,
  formData,
  setFormData,
  error,
  onClearError,
  saving,
  onSave,
  onClose,
}: UserDialogProps) => {
  const { c } = useTokens();
  const isInvalid = !formData.first_name.trim() || !formData.last_name.trim() || !formData.email.trim();

  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} maxWidth="md" fullWidth>
      <DialogTitle>{meta ? 'Редактирование пользователя' : 'Новый пользователь'}</DialogTitle>
      <DialogContent dividers sx={{ borderColor: c.border }}>
        <Stack spacing={3} sx={{ py: 1 }}>
          {error && (
            <Alert severity="error" onClose={onClearError}>
              {error}
            </Alert>
          )}

          <Box>
            <SectionTitle>Основные данные</SectionTitle>
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, md: 6 }}>
                <TextField
                  fullWidth
                  required
                  label="Имя"
                  value={formData.first_name}
                  onChange={(e) => setFormData({ ...formData, first_name: e.target.value })}
                />
              </Grid>
              <Grid size={{ xs: 12, md: 6 }}>
                <TextField
                  fullWidth
                  required
                  label="Фамилия"
                  value={formData.last_name}
                  onChange={(e) => setFormData({ ...formData, last_name: e.target.value })}
                />
              </Grid>
              <Grid size={12}>
                <TextField
                  fullWidth
                  required
                  label="Email"
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                />
              </Grid>
              <Grid size={12}>
                <TextField
                  fullWidth
                  label="URL аватара"
                  value={formData.avatar_url}
                  onChange={(e) => setFormData({ ...formData, avatar_url: e.target.value })}
                  helperText="Ссылка на изображение аватара"
                />
              </Grid>
            </Grid>
          </Box>

          <Box>
            <SectionTitle>Статус и права</SectionTitle>
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, md: 6 }}>
                <TextField
                  select
                  fullWidth
                  label="Роль"
                  disabled={isSelf}
                  helperText={isSelf ? 'Нельзя изменить свою роль' : undefined}
                  value={formData.role}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      role: e.target.value as 'user' | 'admin',
                      is_admin: e.target.value === 'admin',
                    })
                  }
                >
                  {USER_ROLES.map((role) => (
                    <MenuItem key={role.value} value={role.value}>
                      {role.label}
                    </MenuItem>
                  ))}
                </TextField>
              </Grid>
              <Grid size={{ xs: 12, md: 6 }}>
                <Stack spacing={0.5}>
                  <FormControlLabel
                    control={
                      <Switch
                        disabled={isSelf}
                        checked={formData.is_active}
                        onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })}
                      />
                    }
                    label="Активен"
                  />
                  <FormControlLabel
                    control={
                      <Switch
                        checked={formData.email_verified}
                        onChange={(e) => setFormData({ ...formData, email_verified: e.target.checked })}
                      />
                    }
                    label="Email подтверждён"
                  />
                  <FormControlLabel
                    control={
                      <Switch
                        disabled={isSelf}
                        checked={formData.is_admin}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            is_admin: e.target.checked,
                            role: e.target.checked ? 'admin' : 'user',
                          })
                        }
                      />
                    }
                    label="Администратор"
                  />
                </Stack>
              </Grid>
            </Grid>
          </Box>

          <Box>
            <SectionTitle>Последний вход</SectionTitle>
            <TextField
              fullWidth
              label="Дата и время последнего входа"
              type="datetime-local"
              value={formData.last_login}
              onChange={(e) => setFormData({ ...formData, last_login: e.target.value })}
              slotProps={{ inputLabel: { shrink: true } }}
              helperText="Оставьте пустым, если пользователь ещё не входил"
            />
          </Box>

          {meta && (
            <Box>
              <SectionTitle>Служебная информация</SectionTitle>
              <Box
                sx={{
                  p: 1.5,
                  borderRadius: `${radius.md}px`,
                  border: `1px solid ${c.border}`,
                  backgroundColor: c.surface2,
                  display: 'grid',
                  gridTemplateColumns: 'auto 1fr',
                  columnGap: 2,
                  rowGap: 0.5,
                }}
              >
                <Typography variant="body2" color="text.secondary">
                  ID
                </Typography>
                <Typography variant="body2" sx={{ fontFamily: fonts.mono, fontSize: '0.8125rem', wordBreak: 'break-all' }}>
                  {meta.id}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Создан
                </Typography>
                <Typography variant="body2">{meta.created}</Typography>
                {meta.updated && (
                  <>
                    <Typography variant="body2" color="text.secondary">
                      Обновлён
                    </Typography>
                    <Typography variant="body2">{meta.updated}</Typography>
                  </>
                )}
              </Box>
            </Box>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" onClick={onClose} disabled={saving}>
          Отмена
        </Button>
        <Button
          variant="contained"
          onClick={onSave}
          disabled={saving || isInvalid}
          startIcon={saving ? <CircularProgress size={14} color="inherit" /> : undefined}
        >
          Сохранить
        </Button>
      </DialogActions>
    </Dialog>
  );
};
