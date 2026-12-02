import {
  Box,
  Button,
  Chip,
  CircularProgress,
  IconButton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  TableSortLabel,
  Tooltip,
  Typography,
} from '@mui/material';
import { Add as AddIcon, Delete as DeleteIcon, Edit as EditIcon, QuestionAnswer as QuestionIcon } from '@mui/icons-material';
import { CategoryChip, DifficultyChip, EmptyState } from '../../ui';
import { radius, useTokens } from '../../../theme/tokens';
import type { Category, Question } from '../../../types';
import { PublishToggle } from './PublishToggle';
import { ADMIN_PAGE_SIZES } from '../../../queries/admin';

interface QuestionsTableProps {
  questions: Question[];
  categories: Category[];
  isLoading: boolean;
  sortBy: string;
  sortDir: string;
  onSort: (field: string) => void;
  updatingIds: Set<string>;
  onTogglePublished: (question: Question) => void;
  onEdit: (question: Question) => void;
  onDelete: (question: Question) => void;
  total: number;
  page: number;
  onPageChange: (page: number) => void;
  pageSize: number;
  onPageSizeChange: (size: number) => void;
  hasSearch: boolean;
  onClearSearch: () => void;
  onAdd: () => void;
}

const actionButtonSx = { width: 36, height: 36 };

export const QuestionsTable = ({
  questions,
  categories,
  isLoading,
  sortBy,
  sortDir,
  onSort,
  updatingIds,
  onTogglePublished,
  onEdit,
  onDelete,
  total,
  page,
  onPageChange,
  pageSize,
  onPageSizeChange,
  hasSearch,
  onClearSearch,
  onAdd,
}: QuestionsTableProps) => {
  const { c } = useTokens();

  const getCategoryDisplayName = (question: Question) => {
    if (question.category?.name) {
      return question.category.name;
    }
    if (question.category_id) {
      const category = categories.find((cat) => cat.id === question.category_id);
      if (category) {
        return category.name;
      }
    }
    return 'Без категории';
  };

  const sortLabel = (field: string, label: string) => (
    <TableSortLabel
      active={sortBy === field}
      direction={sortBy === field ? (sortDir as 'asc' | 'desc') : 'asc'}
      onClick={() => onSort(field)}
    >
      {label}
    </TableSortLabel>
  );

  return (
    <Box
      sx={{
        border: `1px solid ${c.border}`,
        borderRadius: `${radius.lg}px`,
        backgroundColor: c.surface,
        overflow: 'hidden',
      }}
    >
      <TableContainer sx={{ border: 0, borderRadius: 0 }}>
        <Table size="small" sx={{ minWidth: 760 }}>
          <TableHead>
            <TableRow>
              <TableCell sx={{ width: '40%' }}>{sortLabel('title', 'Название')}</TableCell>
              <TableCell>Категория</TableCell>
              <TableCell>{sortLabel('difficulty', 'Сложность')}</TableCell>
              <TableCell>{sortLabel('is_published', 'Статус')}</TableCell>
              <TableCell align="right">Действия</TableCell>
            </TableRow>
          </TableHead>
          {!isLoading && questions.length > 0 && (
            <TableBody>
              {questions.map((question) => (
                <TableRow key={question.id} hover>
                  <TableCell>
                    <Typography variant="body2" sx={{ fontWeight: 500, color: c.text }}>
                      {question.title}
                    </Typography>
                    <Typography variant="caption" sx={{ color: c.textSubtle, wordBreak: 'break-all' }}>
                      {question.slug}
                    </Typography>
                    {question.source === 'content' && (
                      <Tooltip title="Запись управляется каталогом content/: правьте YAML в репозитории">
                        <Chip label="из content/" size="small" variant="outlined" sx={{ ml: 1 }} />
                      </Tooltip>
                    )}
                  </TableCell>
                  <TableCell>
                    <CategoryChip name={getCategoryDisplayName(question)} />
                  </TableCell>
                  <TableCell>
                    <DifficultyChip difficulty={question.difficulty} />
                  </TableCell>
                  <TableCell>
                    <PublishToggle
                      published={question.is_published}
                      updating={updatingIds.has(question.id)}
                      disabled={question.source === 'content'}
                      onToggle={() => onTogglePublished(question)}
                    />
                  </TableCell>
                  <TableCell align="right">
                    <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                      <Tooltip title="Редактировать">
                        <IconButton
                          aria-label="Редактировать"
                          onClick={() => onEdit(question)}
                          disabled={question.source === 'content'}
                          sx={actionButtonSx}
                        >
                          <EditIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Удалить">
                        <IconButton
                          aria-label="Удалить"
                          onClick={() => onDelete(question)}
                          disabled={question.source === 'content'}
                          sx={{ ...actionButtonSx, '&:hover': { color: c.danger, backgroundColor: c.dangerSoft } }}
                        >
                          <DeleteIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </Stack>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          )}
        </Table>
      </TableContainer>

      {isLoading && (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
          <CircularProgress size={28} />
        </Box>
      )}

      {!isLoading && questions.length === 0 && (
        <Box sx={{ p: 2 }}>
          <EmptyState
            compact
            icon={<QuestionIcon />}
            title={hasSearch ? 'Ничего не найдено' : 'Вопросов пока нет'}
            description={
              hasSearch ? 'Попробуйте изменить запрос или очистить поиск.' : 'Создайте первый вопрос для базы.'
            }
            action={
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} justifyContent="center">
                {hasSearch && (
                  <Button variant="outlined" onClick={onClearSearch}>
                    Очистить поиск
                  </Button>
                )}
                <Button variant="contained" startIcon={<AddIcon />} onClick={onAdd}>
                  Добавить вопрос
                </Button>
              </Stack>
            }
          />
        </Box>
      )}

      {total > 0 && (
        <TablePagination
          component="div"
          count={total}
          page={page - 1}
          onPageChange={(_, newPage) => onPageChange(newPage + 1)}
          rowsPerPage={pageSize}
          onRowsPerPageChange={(e) => onPageSizeChange(Number(e.target.value))}
          rowsPerPageOptions={ADMIN_PAGE_SIZES}
          labelRowsPerPage="Строк на странице"
          labelDisplayedRows={({ from, to, count }) => `${from}–${to} из ${count}`}
          getItemAriaLabel={(type) => (type === 'next' ? 'Следующая страница' : 'Предыдущая страница')}
        />
      )}
    </Box>
  );
};
