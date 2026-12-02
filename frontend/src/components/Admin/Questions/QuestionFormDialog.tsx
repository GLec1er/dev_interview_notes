import {
  Alert,
  Autocomplete,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  Stack,
  Switch,
  Tab,
  Tabs,
  TextField,
  Typography,
  useMediaQuery,
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { ContentEditor } from '../ContentEditor';
import { radius, useTokens } from '../../../theme/tokens';
import { DIFFICULTIES, DIFFICULTY_LABELS } from '../../../utils/difficulty';
import type { Difficulty } from '../../../utils/difficulty';
import type { Category, Company, ContentBlock, User } from '../../../types';
import type { QuestionFormData } from './utils';

interface QuestionFormDialogProps {
  open: boolean;
  isEditing: boolean;
  loadingQuestion?: boolean;
  loadFailed?: boolean;
  onRetry?: () => void;
  formData: QuestionFormData;
  onFormChange: (patch: Partial<QuestionFormData>) => void;
  content: ContentBlock[];
  onContentChange: (content: ContentBlock[]) => void;
  contentTab: number;
  onContentTabChange: (tab: number) => void;
  categories: Category[];
  companies: Company[];
  users: User[];
  isLoadingCategories: boolean;
  isLoadingCompanies: boolean;
  isLoadingUsers: boolean;
  error: string | null;
  onErrorClose: () => void;
  saving: boolean;
  onClose: () => void;
  onSave: () => void;
}

const LOADING_HELPER = 'Загрузка…';

export const QuestionFormDialog = ({
  open,
  isEditing,
  loadingQuestion = false,
  loadFailed = false,
  onRetry,
  formData,
  onFormChange,
  content,
  onContentChange,
  contentTab,
  onContentTabChange,
  categories,
  companies,
  users,
  isLoadingCategories,
  isLoadingCompanies,
  isLoadingUsers,
  error,
  onErrorClose,
  saving,
  onClose,
  onSave,
}: QuestionFormDialogProps) => {
  const { c } = useTokens();
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));
  const canSave = Boolean(formData.category_id && formData.title.trim() && formData.slug.trim());

  return (
    <Dialog
      open={open}
      onClose={saving ? undefined : onClose}
      maxWidth="md"
      fullWidth
      fullScreen={fullScreen}
      slotProps={{ paper: { sx: { maxHeight: fullScreen ? undefined : '90vh' } } }}
    >
      <DialogTitle>{isEditing ? 'Редактирование вопроса' : 'Новый вопрос'}</DialogTitle>

      <DialogContent dividers>
        {loadingQuestion && (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
            <CircularProgress size={28} aria-label="Загрузка вопроса" />
          </Box>
        )}
        {loadFailed && (
          <Alert
            severity="error"
            action={
              <Button color="inherit" size="small" onClick={onRetry}>
                Повторить
              </Button>
            }
          >
            Не удалось загрузить вопрос.
          </Alert>
        )}
        {!loadingQuestion && !loadFailed && (<>
        {error && (
          <Alert severity="error" onClose={onErrorClose} sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}

        <Tabs value={contentTab} onChange={(_, v: number) => onContentTabChange(v)} sx={{ mb: 2.5 }}>
          <Tab label="Основное" />
          <Tab label="Содержание" />
        </Tabs>

        {contentTab === 0 ? (
          <Stack spacing={2}>
            <TextField
              fullWidth
              required
              label="Название"
              value={formData.title}
              onChange={(e) => onFormChange({ title: e.target.value })}
            />
            <TextField
              fullWidth
              required
              label="Slug"
              value={formData.slug}
              onChange={(e) => onFormChange({ slug: e.target.value })}
              helperText="Версия названия для URL: латиница, цифры и дефисы"
            />
            <TextField
              select
              fullWidth
              required
              label="Категория"
              value={formData.category_id}
              onChange={(e) => onFormChange({ category_id: e.target.value })}
              disabled={isLoadingCategories}
              helperText={isLoadingCategories ? LOADING_HELPER : undefined}
            >
              <MenuItem value="">
                <em>Выберите категорию</em>
              </MenuItem>
              {categories.map((category) => (
                <MenuItem key={category.id} value={category.id}>
                  {category.name}
                </MenuItem>
              ))}
            </TextField>
            <Autocomplete
              multiple
              fullWidth
              options={companies}
              getOptionLabel={(company) => company.name}
              isOptionEqualToValue={(a, b) => a.id === b.id}
              value={companies.filter((company) => formData.company_ids.includes(company.id))}
              onChange={(_, selected) => onFormChange({ company_ids: selected.map((company) => company.id) })}
              disabled={isLoadingCompanies}
              noOptionsText="Компании не найдены"
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Компании (необязательно)"
                  helperText={isLoadingCompanies ? LOADING_HELPER : 'Где встречался вопрос'}
                />
              )}
            />
            <TextField
              select
              fullWidth
              label="Автор (необязательно)"
              value={formData.user_id}
              onChange={(e) => onFormChange({ user_id: e.target.value })}
              disabled={isLoadingUsers}
              helperText={isLoadingUsers ? LOADING_HELPER : undefined}
            >
              <MenuItem value="">
                <em>Не назначен</em>
              </MenuItem>
              {users.map((user) => (
                <MenuItem key={user.id} value={user.id}>
                  {user.first_name} {user.last_name} ({user.email})
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              fullWidth
              label="Сложность"
              value={formData.difficulty}
              onChange={(e) => onFormChange({ difficulty: e.target.value as Difficulty })}
            >
              {DIFFICULTIES.map((d) => (
                <MenuItem key={d} value={d}>
                  {DIFFICULTY_LABELS[d]}
                </MenuItem>
              ))}
            </TextField>
            <Box
              sx={{
                p: 1.5,
                border: `1px solid ${c.border}`,
                borderRadius: `${radius.md}px`,
                backgroundColor: c.surface2,
              }}
            >
              <FormControlLabel
                control={
                  <Switch
                    checked={formData.is_published}
                    onChange={(e) => onFormChange({ is_published: e.target.checked })}
                  />
                }
                label={
                  <Typography variant="body2" sx={{ fontWeight: 500 }}>
                    {formData.is_published ? 'Опубликован' : 'Черновик'}
                  </Typography>
                }
              />
              <Typography variant="caption" sx={{ display: 'block', color: c.textMuted, mt: 0.25 }}>
                {formData.is_published
                  ? 'Вопрос виден пользователям'
                  : 'Вопрос виден только в админке'}
              </Typography>
            </Box>
          </Stack>
        ) : (
          <ContentEditor content={content} onChange={onContentChange} maxHeight="400px" />
        )}
        </>)}
      </DialogContent>

      <DialogActions>
        <Button variant="outlined" onClick={onClose} disabled={saving}>
          Отмена
        </Button>
        <Button
          variant="contained"
          onClick={onSave}
          disabled={!canSave || saving || loadingQuestion || loadFailed}
          startIcon={saving ? <CircularProgress size={14} color="inherit" /> : undefined}
        >
          Сохранить
        </Button>
      </DialogActions>
    </Dialog>
  );
};
