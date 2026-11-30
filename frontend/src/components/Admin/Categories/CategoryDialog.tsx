import type { Dispatch, SetStateAction } from 'react';
import {
  Alert,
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
} from '@mui/material';

export interface CategoryFormData {
  name: string;
  slug: string;
  description: string;
  is_active: boolean;
}

interface CategoryDialogProps {
  open: boolean;
  isEditing: boolean;
  formData: CategoryFormData;
  setFormData: Dispatch<SetStateAction<CategoryFormData>>;
  error: string | null;
  onClearError: () => void;
  saving: boolean;
  onSave: () => void;
  onClose: () => void;
}

export const CategoryDialog = ({
  open,
  isEditing,
  formData,
  setFormData,
  error,
  onClearError,
  saving,
  onSave,
  onClose,
}: CategoryDialogProps) => (
  <Dialog open={open} onClose={saving ? undefined : onClose} maxWidth="sm" fullWidth>
    <DialogTitle>{isEditing ? 'Редактирование категории' : 'Новая категория'}</DialogTitle>
    <DialogContent>
      <Stack spacing={2} sx={{ pt: 1 }}>
        {error && (
          <Alert severity="error" onClose={onClearError}>
            {error}
          </Alert>
        )}
        <TextField
          fullWidth
          label="Название"
          value={formData.name}
          onChange={(e) => setFormData({ ...formData, name: e.target.value })}
        />
        <TextField
          fullWidth
          label="Slug"
          value={formData.slug}
          onChange={(e) => setFormData({ ...formData, slug: e.target.value })}
          helperText="Латиница, цифры и дефисы, например python-basics"
        />
        <TextField
          fullWidth
          label="Описание"
          value={formData.description}
          onChange={(e) => setFormData({ ...formData, description: e.target.value })}
          multiline
          rows={3}
        />
        <FormControlLabel
          control={
            <Switch
              checked={formData.is_active}
              onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })}
            />
          }
          label={formData.is_active ? 'Категория активна' : 'Категория неактивна'}
        />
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
