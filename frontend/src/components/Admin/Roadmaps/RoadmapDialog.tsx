import type { Dispatch, SetStateAction } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import { fonts, radius, useTokens } from '../../../theme/tokens';

export interface RoadmapFormData {
  title: string;
  profession: string;
  description: string;
  is_active: boolean;
}

export interface RoadmapMeta {
  id: string;
  slug: string;
  created: string;
  updated: string;
}

interface RoadmapDialogProps {
  open: boolean;
  meta: RoadmapMeta | null;
  professions: string[];
  formData: RoadmapFormData;
  setFormData: Dispatch<SetStateAction<RoadmapFormData>>;
  previewSlug: string;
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

export const RoadmapDialog = ({
  open,
  meta,
  professions,
  formData,
  setFormData,
  previewSlug,
  error,
  onClearError,
  saving,
  onSave,
  onClose,
}: RoadmapDialogProps) => {
  const { c } = useTokens();
  const panelSx = {
    p: 1.5,
    borderRadius: `${radius.md}px`,
    border: `1px solid ${c.border}`,
    backgroundColor: c.surface2,
  };

  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} maxWidth="md" fullWidth>
      <DialogTitle>{meta ? 'Редактирование роадмапа' : 'Новый роадмап'}</DialogTitle>
      <DialogContent dividers sx={{ borderColor: c.border }}>
        <Stack spacing={3} sx={{ py: 1 }}>
          {error && (
            <Alert severity="error" onClose={onClearError}>
              {error}
            </Alert>
          )}

          <Box>
            <SectionTitle>Основные данные</SectionTitle>
            <Stack spacing={2}>
              <TextField
                fullWidth
                required
                label="Название"
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
              />
              <Box>
                <TextField
                  select
                  fullWidth
                  required
                  label="Профессия"
                  value={formData.profession}
                  onChange={(e) => setFormData({ ...formData, profession: e.target.value })}
                >
                  {professions.map((profession) => (
                    <MenuItem key={profession} value={profession}>
                      {profession}
                    </MenuItem>
                  ))}
                  <MenuItem value="">Своя профессия…</MenuItem>
                </TextField>
                {!professions.includes(formData.profession) && formData.profession && (
                  <Alert severity="info" sx={{ mt: 1 }}>
                    Будет добавлена новая профессия: «{formData.profession}»
                  </Alert>
                )}
              </Box>
              <TextField
                fullWidth
                label="Описание"
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                multiline
                rows={4}
                helperText="Необязательное описание роадмапа"
              />
            </Stack>
          </Box>

          <Box>
            <SectionTitle>Статус</SectionTitle>
            <FormControlLabel
              control={
                <Switch
                  checked={formData.is_active}
                  onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })}
                />
              }
              label="Роадмап активен"
            />
          </Box>

          <Box>
            <SectionTitle>Предпросмотр</SectionTitle>
            <Stack spacing={1.25} sx={{ ...panelSx, p: 2 }}>
              <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                {formData.title || 'Название роадмапа'}
              </Typography>
              {formData.profession && <Chip label={formData.profession} size="small" sx={{ alignSelf: 'flex-start' }} />}
              {formData.description && (
                <Typography variant="body2" color="text.secondary">
                  {formData.description}
                </Typography>
              )}
              <Typography variant="caption" color="text.secondary" sx={{ fontFamily: fonts.mono }}>
                Slug: {previewSlug}
              </Typography>
            </Stack>
          </Box>

          {meta && (
            <Box>
              <SectionTitle>Служебная информация</SectionTitle>
              <Box
                sx={{
                  ...panelSx,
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
                <Typography variant="body2" color="text.secondary">
                  Обновлён
                </Typography>
                <Typography variant="body2">{meta.updated}</Typography>
                <Typography variant="body2" color="text.secondary">
                  Текущий slug
                </Typography>
                <Typography variant="body2" sx={{ fontFamily: fonts.mono, fontSize: '0.8125rem', wordBreak: 'break-all' }}>
                  {meta.slug}
                </Typography>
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
          disabled={saving || !formData.title.trim() || !formData.profession.trim()}
          startIcon={saving ? <CircularProgress size={14} color="inherit" /> : undefined}
        >
          Сохранить
        </Button>
      </DialogActions>
    </Dialog>
  );
};
