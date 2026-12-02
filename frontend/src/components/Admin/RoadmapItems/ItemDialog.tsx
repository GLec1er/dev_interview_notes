import type { ReactNode } from 'react';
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
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  CheckCircle as CheckedIcon,
  Close as RemoveIcon,
  RadioButtonUnchecked as UncheckedIcon,
} from '@mui/icons-material';
import type { Category, Question } from '../../../types';
import { radius, useTokens } from '../../../theme/tokens';
import { getDifficultyLabel } from '../../../utils/difficulty';
import { SearchInput } from '../../ui';

interface ItemDialogProps {
  open: boolean;
  editingOrder: number | null;
  itemOrder: number;
  onOrderChange: (order: number) => void;
  itemTitle: string;
  onTitleChange: (title: string) => void;
  categories: Category[];
  selectedCategory: string;
  filterCategory: string;
  onSelectCategory: (categoryId: string) => void;
  selectedQuestions: Question[];
  filteredQuestions: Question[];
  onToggleQuestion: (question: Question) => void;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  error: string | null;
  onClearError: () => void;
  saving: boolean;
  onSave: () => void;
  onClose: () => void;
}

const SectionTitle = ({ children }: { children: ReactNode }) => (
  <Typography variant="overline" color="text.secondary" sx={{ display: 'block', mb: 1, lineHeight: 1.5 }}>
    {children}
  </Typography>
);

export const ItemDialog = ({
  open,
  editingOrder,
  itemOrder,
  onOrderChange,
  itemTitle,
  onTitleChange,
  categories,
  selectedCategory,
  filterCategory,
  onSelectCategory,
  selectedQuestions,
  filteredQuestions,
  onToggleQuestion,
  searchQuery,
  onSearchChange,
  error,
  onClearError,
  saving,
  onSave,
  onClose,
}: ItemDialogProps) => {
  const { c } = useTokens();
  const categoryName = (id?: string) => categories.find((cat) => cat.id === id)?.name || 'Без категории';
  const isEditing = editingOrder !== null;

  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} maxWidth="md" fullWidth>
      <DialogTitle>
        {isEditing ? 'Редактирование шага' : 'Новый шаг'}
        {isEditing && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            Текущий порядок: {editingOrder}
          </Typography>
        )}
      </DialogTitle>

      <DialogContent dividers sx={{ borderColor: c.border }}>
        <Stack spacing={3} sx={{ py: 1 }}>
          <TextField
            fullWidth
            label="Название шага"
            value={itemTitle}
            onChange={(e) => onTitleChange(e.target.value)}
            slotProps={{ htmlInput: { maxLength: 200 } }}
            helperText="Если пусто, показывается название категории"
          />
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField
              label="Порядок"
              type="number"
              value={itemOrder}
              onChange={(e) => onOrderChange(parseInt(e.target.value) || 1)}
              helperText="Позиция в роадмапе"
              sx={{ width: { xs: '100%', sm: 160 }, flexShrink: 0 }}
            />
            <TextField
              select
              fullWidth
              label="Категория (необязательно)"
              value={selectedCategory}
              onChange={(e) => onSelectCategory(e.target.value)}
              helperText={filterCategory ? 'Ниже показаны только вопросы выбранной категории' : ' '}
            >
              <MenuItem value="">Без категории</MenuItem>
              {categories.map(
                (category) =>
                  category && (
                    <MenuItem key={category.id} value={category.id}>
                      {category.name}
                    </MenuItem>
                  ),
              )}
            </TextField>
          </Stack>

          <Box>
            <SectionTitle>Выбранные вопросы ({selectedQuestions.length})</SectionTitle>
            {selectedQuestions.length === 0 ? (
              <Alert severity="info">Вопросы не выбраны. Выберите хотя бы один вопрос из списка ниже.</Alert>
            ) : (
              <Box
                sx={{
                  border: `1px solid ${c.border}`,
                  borderRadius: `${radius.md}px`,
                  maxHeight: 200,
                  overflow: 'auto',
                }}
              >
                {selectedQuestions.map((question, index) => (
                  <Stack
                    key={question.id}
                    direction="row"
                    alignItems="center"
                    spacing={1}
                    sx={{ px: 1.5, py: 0.75, '&:not(:last-of-type)': { borderBottom: `1px solid ${c.border}` } }}
                  >
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography variant="body2" sx={{ fontWeight: 500 }}>
                        {index + 1}. {question.title}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {question.slug} · {categoryName(question.category_id)}
                      </Typography>
                    </Box>
                    <Tooltip title="Убрать из шага">
                      <IconButton onClick={() => onToggleQuestion(question)} aria-label="Убрать из шага">
                        <RemoveIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </Stack>
                ))}
              </Box>
            )}
          </Box>

          <Box>
            <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
              <SectionTitle>Поиск и выбор вопросов</SectionTitle>
              {filterCategory && (
                <Chip
                  size="small"
                  label={`Категория: ${categories.find((cat) => cat.id === filterCategory)?.name || '—'}`}
                  onDelete={() => onSelectCategory('')}
                  sx={{ mb: 1 }}
                />
              )}
            </Stack>
            <SearchInput value={searchQuery} onChange={onSearchChange} placeholder="Поиск по названию или slug" sx={{ mb: 1.5 }} />
            <Box
              sx={{
                border: `1px solid ${c.border}`,
                borderRadius: `${radius.md}px`,
                maxHeight: 300,
                overflow: 'auto',
              }}
            >
              {filteredQuestions.length === 0 ? (
                <Typography variant="body2" color="text.secondary" sx={{ p: 4, textAlign: 'center' }}>
                  {searchQuery
                    ? 'Ничего не найдено'
                    : filterCategory
                      ? 'В этой категории нет вопросов'
                      : 'Нет доступных вопросов'}
                </Typography>
              ) : (
                <List disablePadding>
                  {filteredQuestions.map((question) => {
                    const isSelected = selectedQuestions.some((q) => q.id === question.id);
                    return (
                      <ListItemButton
                        key={question.id}
                        selected={isSelected}
                        onClick={() => onToggleQuestion(question)}
                        sx={{
                          borderRadius: 0,
                          minHeight: 44,
                          '&:not(:last-of-type)': { borderBottom: `1px solid ${c.border}` },
                        }}
                      >
                        <ListItemIcon sx={{ minWidth: 32 }}>
                          {isSelected ? (
                            <CheckedIcon sx={{ fontSize: 20, color: c.accent }} />
                          ) : (
                            <UncheckedIcon sx={{ fontSize: 20, color: c.textSubtle }} />
                          )}
                        </ListItemIcon>
                        <ListItemText
                          primary={question.title}
                          secondary={`${question.slug} · ${getDifficultyLabel(question.difficulty)} · ${categoryName(question.category_id)}`}
                          slotProps={{
                            primary: { variant: 'body2', fontWeight: 500 },
                            secondary: { variant: 'caption' },
                          }}
                        />
                      </ListItemButton>
                    );
                  })}
                </List>
              )}
            </Box>
          </Box>

          {error && (
            <Alert severity="error" onClose={onClearError}>
              {error}
            </Alert>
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
          disabled={saving || selectedQuestions.length === 0}
          startIcon={saving ? <CircularProgress size={14} color="inherit" /> : undefined}
        >
          Сохранить
        </Button>
      </DialogActions>
    </Dialog>
  );
};
