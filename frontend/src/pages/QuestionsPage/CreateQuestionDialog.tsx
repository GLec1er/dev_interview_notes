import { useState } from 'react';
import type { ChangeEvent } from 'react';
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
} from '@mui/material';
import { questionService } from '../../services/questionService';
import { ContentEditor } from '../../components/Admin/ContentEditor';
import type { Category, ContentBlock } from '../../types';
import { DIFFICULTIES, DIFFICULTY_LABELS } from '../../utils/difficulty';
import type { Difficulty } from '../../utils/difficulty';

interface FormState {
  title: string;
  slug: string;
  difficulty: Difficulty;
  category_id: string;
}

const EMPTY_FORM: FormState = { title: '', slug: '', difficulty: 'easy', category_id: '' };

const slugify = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .trim();

const getErrorDetail = (err: unknown): string => {
  const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
  return typeof detail === 'string' && detail ? detail : 'Не удалось сохранить вопрос';
};

interface CreateQuestionDialogProps {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
  categories: Category[];
  isLoadingCategories: boolean;
}

export const CreateQuestionDialog = ({
  open,
  onClose,
  onCreated,
  categories,
  isLoadingCategories,
}: CreateQuestionDialogProps) => {
  const [contentTab, setContentTab] = useState(0);
  const [formData, setFormData] = useState<FormState>(EMPTY_FORM);
  const [content, setContent] = useState<ContentBlock[]>([]);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const handleClose = () => {
    onClose();
    setFormData(EMPTY_FORM);
    setContent([]);
    setContentTab(0);
    setDialogError(null);
  };

  const handleTitleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const title = e.target.value;
    setFormData({ ...formData, title, slug: slugify(title) });
  };

  const handleSave = async () => {
    try {
      setDialogError(null);
      setIsSaving(true);

      if (!formData.category_id) {
        setDialogError('Пожалуйста, выберите категорию');
        setIsSaving(false);
        return;
      }
      if (!formData.title.trim()) {
        setDialogError('Название вопроса обязательно');
        setIsSaving(false);
        return;
      }
      if (!formData.slug.trim()) {
        setDialogError('URL-адрес вопроса обязателен');
        setIsSaving(false);
        return;
      }

      await questionService.createQuestion({
        title: formData.title,
        slug: formData.slug,
        difficulty: formData.difficulty,
        is_published: true,
        content,
        category_id: formData.category_id,
      });

      handleClose();
      onCreated();
    } catch (err) {
      setDialogError(getErrorDetail(err));
    } finally {
      setIsSaving(false);
    }
  };

  const canSave = Boolean(formData.category_id && formData.title.trim() && formData.slug.trim()) && !isSaving;

  return (
    <Dialog open={open} onClose={handleClose} maxWidth="md" fullWidth slotProps={{ paper: { sx: { maxHeight: '90vh' } } }}>
      <DialogTitle>Новый вопрос</DialogTitle>
      <DialogContent>
        {dialogError && (
          <Alert severity="error" onClose={() => setDialogError(null)} sx={{ mb: 2 }}>
            {dialogError}
          </Alert>
        )}
        <Tabs value={contentTab} onChange={(_, v: number) => setContentTab(v)} sx={{ mb: 3 }}>
          <Tab label="Основное" />
          <Tab label="Содержание" />
        </Tabs>

        {contentTab === 0 ? (
          <Stack spacing={2}>
            <TextField fullWidth label="Название вопроса" required value={formData.title} onChange={handleTitleChange} />
            <TextField
              fullWidth
              label="URL-адрес вопроса"
              required
              value={formData.slug}
              onChange={(e) => setFormData({ ...formData, slug: e.target.value })}
              helperText="Генерируется из названия, можно изменить"
            />
            <FormControl fullWidth required disabled={isLoadingCategories}>
              <InputLabel id="create-question-category-label">Категория</InputLabel>
              <Select
                labelId="create-question-category-label"
                label="Категория"
                value={formData.category_id}
                onChange={(e) => setFormData({ ...formData, category_id: e.target.value })}
                endAdornment={isLoadingCategories ? <CircularProgress size={16} sx={{ mr: 3 }} /> : undefined}
              >
                <MenuItem value="">
                  <em>Выберите категорию</em>
                </MenuItem>
                {categories.map((category) => (
                  <MenuItem key={category.id} value={category.id}>
                    {category.name}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <FormControl fullWidth>
              <InputLabel id="create-question-difficulty-label">Сложность</InputLabel>
              <Select
                labelId="create-question-difficulty-label"
                label="Сложность"
                value={formData.difficulty}
                onChange={(e) => setFormData({ ...formData, difficulty: e.target.value as Difficulty })}
              >
                {DIFFICULTIES.map((d) => (
                  <MenuItem key={d} value={d}>
                    {DIFFICULTY_LABELS[d]}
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
        <Button variant="outlined" onClick={handleClose}>
          Отмена
        </Button>
        <Button
          variant="contained"
          onClick={handleSave}
          disabled={!canSave}
          startIcon={isSaving ? <CircularProgress size={14} color="inherit" /> : undefined}
        >
          {isSaving ? 'Сохранение…' : 'Создать вопрос'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
