import type { Dispatch, SetStateAction } from 'react';
import {
  Alert,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Tab,
  Tabs,
  TextField,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import { ContentEditor } from '../../components/Admin/ContentEditor';
import type { Category, ContentBlock } from '../../types';
import { DIFFICULTIES, DIFFICULTY_LABELS } from '../../utils/difficulty';
import type { Difficulty } from '../../utils/difficulty';
import type { QuestionFormData } from './useQuestionAdmin';

const useFullScreenDialog = () => {
  const theme = useTheme();
  return useMediaQuery(theme.breakpoints.down('sm'));
};

interface QuestionEditDialogProps {
  open: boolean;
  form: QuestionFormData;
  setForm: Dispatch<SetStateAction<QuestionFormData>>;
  onTitleChange: (title: string) => void;
  content: ContentBlock[];
  setContent: (content: ContentBlock[]) => void;
  tab: number;
  setTab: (tab: number) => void;
  categories: Category[];
  saving: boolean;
  error: string | null;
  clearError: () => void;
  onClose: () => void;
  onSave: () => void;
}

export const QuestionEditDialog = ({
  open,
  form,
  setForm,
  onTitleChange,
  content,
  setContent,
  tab,
  setTab,
  categories,
  saving,
  error,
  clearError,
  onClose,
  onSave,
}: QuestionEditDialogProps) => {
  const fullScreen = useFullScreenDialog();
  const canSave = Boolean(form.category_id && form.title.trim() && form.slug.trim()) && !saving;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="md"
      fullWidth
      fullScreen={fullScreen}
      slotProps={{ paper: { sx: { maxHeight: fullScreen ? undefined : '90vh' } } }}
    >
      <DialogTitle>Редактировать вопрос</DialogTitle>
      <DialogContent>
        {error && (
          <Alert severity="error" onClose={clearError} sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}
        <Tabs value={tab} onChange={(_event, value: number) => setTab(value)} sx={{ mb: 3 }}>
          <Tab label="Основное" />
          <Tab label="Содержание" />
        </Tabs>

        {tab === 0 ? (
          <Stack spacing={2.5} sx={{ pt: 0.5 }}>
            <TextField
              fullWidth
              label="Название вопроса"
              required
              value={form.title}
              onChange={(event) => onTitleChange(event.target.value)}
            />
            <TextField
              fullWidth
              label="URL-адрес вопроса"
              required
              value={form.slug}
              onChange={(event) => setForm((prev) => ({ ...prev, slug: event.target.value }))}
              helperText="Генерируется из названия автоматически"
            />
            <FormControl fullWidth required>
              <InputLabel id="question-edit-category">Категория</InputLabel>
              <Select
                labelId="question-edit-category"
                value={form.category_id}
                label="Категория"
                onChange={(event) => setForm((prev) => ({ ...prev, category_id: event.target.value }))}
              >
                <MenuItem value="">
                  <em>Выберите категорию</em>
                </MenuItem>
                {categories.map((cat) => (
                  <MenuItem key={cat.id} value={cat.id}>
                    {cat.name}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <FormControl fullWidth>
              <InputLabel id="question-edit-difficulty">Сложность</InputLabel>
              <Select
                labelId="question-edit-difficulty"
                value={form.difficulty}
                label="Сложность"
                onChange={(event) => setForm((prev) => ({ ...prev, difficulty: event.target.value as Difficulty }))}
              >
                {DIFFICULTIES.map((value) => (
                  <MenuItem key={value} value={value}>
                    {DIFFICULTY_LABELS[value]}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Stack>
        ) : (
          <ContentEditor content={content} onChange={setContent} maxHeight="400px" />
        )}
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" onClick={onClose}>
          Отмена
        </Button>
        <Button
          variant="contained"
          onClick={onSave}
          disabled={!canSave}
          startIcon={saving ? <CircularProgress size={14} color="inherit" /> : undefined}
        >
          {saving ? 'Сохранение…' : 'Сохранить изменения'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

interface AnswerDialogProps {
  open: boolean;
  mode: 'add' | 'edit';
  content: ContentBlock[];
  setContent: (content: ContentBlock[]) => void;
  saving: boolean;
  error: string | null;
  clearError: () => void;
  onClose: () => void;
  onSave: () => void;
}

export const AnswerDialog = ({
  open,
  mode,
  content,
  setContent,
  saving,
  error,
  clearError,
  onClose,
  onSave,
}: AnswerDialogProps) => {
  const fullScreen = useFullScreenDialog();
  const isEdit = mode === 'edit';

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="md"
      fullWidth
      fullScreen={fullScreen}
      slotProps={{ paper: { sx: { maxHeight: fullScreen ? undefined : '90vh' } } }}
    >
      <DialogTitle>{isEdit ? 'Редактировать ответ' : 'Новый ответ'}</DialogTitle>
      <DialogContent>
        {error && (
          <Alert severity="error" onClose={clearError} sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}
        <ContentEditor content={content} onChange={setContent} maxHeight="400px" />
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" onClick={onClose}>
          Отмена
        </Button>
        <Button
          variant="contained"
          onClick={onSave}
          disabled={content.length === 0 || saving}
          startIcon={saving ? <CircularProgress size={14} color="inherit" /> : undefined}
        >
          {saving ? 'Сохранение…' : isEdit ? 'Сохранить изменения' : 'Добавить ответ'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
