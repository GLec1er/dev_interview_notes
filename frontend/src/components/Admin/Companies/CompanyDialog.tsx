import type { ChangeEvent, Dispatch, SetStateAction } from 'react';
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
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import { radius, useTokens } from '../../../theme/tokens';

export interface CompanyFormData {
  name: string;
  slug: string;
  description: string;
  logo_url: string;
  is_active: boolean;
}

interface CompanyDialogProps {
  open: boolean;
  isEditing: boolean;
  formData: CompanyFormData;
  setFormData: Dispatch<SetStateAction<CompanyFormData>>;
  onFieldChange: (e: ChangeEvent<HTMLInputElement>) => void;
  error: string | null;
  onClearError: () => void;
  saving: boolean;
  onSave: () => void;
  onClose: () => void;
}

export const CompanyDialog = ({
  open,
  isEditing,
  formData,
  setFormData,
  onFieldChange,
  error,
  onClearError,
  saving,
  onSave,
  onClose,
}: CompanyDialogProps) => {
  const { c } = useTokens();
  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{isEditing ? 'Редактирование компании' : 'Новая компания'}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {error && (
            <Alert severity="error" onClose={onClearError}>
              {error}
            </Alert>
          )}
          <TextField
            fullWidth
            label="Название компании"
            name="name"
            value={formData.name}
            onChange={onFieldChange}
            placeholder="Например, Яндекс"
          />
          <TextField
            fullWidth
            label="Slug"
            name="slug"
            value={formData.slug}
            onChange={onFieldChange}
            placeholder="Например, yandex"
            helperText="Только латиница, цифры, дефисы и подчёркивания"
          />
          <TextField
            fullWidth
            label="Описание"
            name="description"
            value={formData.description}
            onChange={onFieldChange}
            placeholder="Короткое описание компании"
            multiline
            rows={3}
          />
          <Stack direction="row" spacing={1.5} alignItems="flex-start">
            <Box
              sx={{
                width: 40,
                height: 40,
                mt: 0.25,
                flexShrink: 0,
                borderRadius: `${radius.sm}px`,
                border: `1px solid ${c.border}`,
                backgroundColor: '#fff',
                display: 'grid',
                placeItems: 'center',
                overflow: 'hidden',
              }}
            >
              {formData.logo_url && (
                <Box
                  component="img" loading="lazy" decoding="async"
                  src={formData.logo_url}
                  alt=""
                  sx={{ width: '100%', height: '100%', objectFit: 'contain', p: 0.5 }}
                />
              )}
            </Box>
            <TextField
              fullWidth
              label="URL логотипа"
              name="logo_url"
              value={formData.logo_url}
              onChange={onFieldChange}
              placeholder="https://example.com/logo.png"
            />
          </Stack>
          <Box sx={{ p: 1.5, borderRadius: `${radius.md}px`, border: `1px solid ${c.border}`, backgroundColor: c.surface2 }}>
            <FormControlLabel
              control={
                <Switch
                  checked={formData.is_active}
                  onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })}
                />
              }
              label={formData.is_active ? 'Активна' : 'Неактивна'}
            />
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
              {formData.is_active ? 'Компания видна пользователям' : 'Компания скрыта от пользователей'}
            </Typography>
          </Box>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" onClick={onClose} disabled={saving}>
          Отмена
        </Button>
        <Button
          variant="contained"
          onClick={onSave}
          disabled={saving}
          startIcon={saving ? <CircularProgress size={14} color="inherit" /> : undefined}
        >
          Сохранить
        </Button>
      </DialogActions>
    </Dialog>
  );
};
