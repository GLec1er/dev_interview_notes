import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  IconButton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  Add as AddIcon,
  ArrowBack as ArrowBackIcon,
  ArrowDownward as DownIcon,
  ArrowUpward as UpIcon,
  DeleteOutline as DeleteIcon,
  EditOutlined as EditIcon,
  FormatListNumbered as StepsIcon,
} from '@mui/icons-material';
import { isAxiosError } from 'axios';
import { roadmapService } from '../../../services/roadmapService';
import { categoryService } from '../../../services/categoryService';
import { questionService } from '../../../services/questionService';
import type { RoadmapItem, RoadmapItemCreate, RoadmapListResponse, RoadmapResponse } from '../../../services/roadmapService';
import type { Category, Question } from '../../../types';
import { plural } from '../../../utils/difficulty';
import { CategoryChip, ConfirmDialog, EmptyState } from '../../ui';
import { ContentManagedNotice, SectionHeader } from '../common';
import { editHint, isContentManaged } from '../contentManaged';
import { ItemDialog } from './ItemDialog';

const COLUMNS = 5;

const apiError = (err: unknown, fallback: string) => {
  const detail = isAxiosError(err) ? err.response?.data?.detail : undefined;
  return typeof detail === 'string' ? detail : fallback;
};

const formatDate = (dateString: string | null) => {
  if (!dateString) return '—';
  return new Date(dateString).toLocaleDateString('ru-RU', { year: 'numeric', month: 'short', day: 'numeric' });
};

interface ItemsData {
  roadmap: RoadmapResponse;
  categories: Category[];
  questions: Question[];
}

// Роадмап обязателен; категории и вопросы для выбора необязательны: при ошибке будут пустые списки.
const fetchItemsData = async (slug: string): Promise<ItemsData> => {
  const roadmap = await roadmapService.getRoadmapBySlug(slug);
  let categories: Category[] = [];
  try {
    const data = await categoryService.getCategories();
    categories = Array.isArray(data) ? data : data?.items || [];
  } catch (err) {
    console.error('Failed to load categories:', err);
  }
  let questions: Question[] = [];
  try {
    const data = await questionService.getQuestions(1, 1000, true);
    questions = Array.isArray(data) ? data : data?.items || [];
  } catch (err) {
    console.error('Failed to load questions:', err);
  }
  return { roadmap, categories, questions };
};

interface ItemsManagerProps {
  roadmap: RoadmapListResponse;
  onBack: () => void;
}

export const ItemsManager = ({ roadmap, onBack }: ItemsManagerProps) => {
  // Шаги роадмапа из content/ правятся в YAML: API ответит 409 на любую правку.
  const locked = isContentManaged(roadmap);
  const [roadmapDetail, setRoadmapDetail] = useState<RoadmapResponse | null>(null);
  const [items, setItems] = useState<RoadmapItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [openDialog, setOpenDialog] = useState(false);
  const [editingItem, setEditingItem] = useState<RoadmapItem | null>(null);
  const [selectedQuestions, setSelectedQuestions] = useState<Question[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [filterCategory, setFilterCategory] = useState<string>('');
  const [itemOrder, setItemOrder] = useState<number>(1);
  const [itemTitle, setItemTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [isMoving, setIsMoving] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<RoadmapItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const applyData = useCallback((data: ItemsData) => {
    setRoadmapDetail(data.roadmap);
    setItems(data.roadmap.roadmap_items || []);
    setCategories(data.categories);
    setQuestions(data.questions);
    setError(null);
  }, []);
  const failData = useCallback((err: unknown) => {
    console.error('Failed to load data:', err);
    setError('Не удалось загрузить данные. Попробуйте ещё раз.');
  }, []);

  // Повторная загрузка после изменений.
  const loadData = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      applyData(await fetchItemsData(roadmap.slug));
    } catch (err) {
      failData(err);
    } finally {
      setIsLoading(false);
    }
  }, [roadmap.slug, applyData, failData]);

  // Первая загрузка: state меняется только в колбэках запроса; ответ после размонтирования игнорируется.
  useEffect(() => {
    let ignore = false;
    fetchItemsData(roadmap.slug)
      .then((data) => !ignore && applyData(data))
      .catch((err) => !ignore && failData(err))
      .finally(() => !ignore && setIsLoading(false));
    return () => {
      ignore = true;
    };
  }, [roadmap.slug, applyData, failData]);

  const filteredQuestions = useMemo(() => {
    let filtered = questions;
    if (filterCategory) {
      filtered = filtered.filter((q) => q.category_id === filterCategory);
    }
    if (searchQuery.trim() !== '') {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter((q) => q.title.toLowerCase().includes(query) || q.slug.toLowerCase().includes(query));
    }
    return filtered;
  }, [questions, filterCategory, searchQuery]);

  const sortedItems = useMemo(() => [...items].sort((a, b) => a.order - b.order), [items]);

  const handleOpenDialog = (item?: RoadmapItem) => {
    if (item) {
      setEditingItem(item);
      setSelectedCategory(item.category_id || '');
      setItemOrder(item.order);
      setItemTitle(item.title ?? '');
      setSelectedQuestions(questions.filter((q) => item.question_ids?.includes(q.id)));
    } else {
      setEditingItem(null);
      setSelectedCategory('');
      setItemOrder(items.length + 1);
      setItemTitle('');
      setSelectedQuestions([]);
    }
    setOpenDialog(true);
  };

  const handleCloseDialog = () => {
    setOpenDialog(false);
    setEditingItem(null);
    setError(null);
    setSelectedQuestions([]);
    setSelectedCategory('');
    setFilterCategory('');
    setSearchQuery('');
  };

  const handleSelectCategory = (categoryId: string) => {
    setSelectedCategory(categoryId);
    setFilterCategory(categoryId);
  };

  const handleToggleQuestion = (question: Question) => {
    if (selectedQuestions.some((q) => q.id === question.id)) {
      setSelectedQuestions((prev) => prev.filter((q) => q.id !== question.id));
    } else {
      setSelectedQuestions((prev) => [...prev, question]);
    }
  };

  const handleSaveItem = async () => {
    try {
      setError(null);

      if (selectedQuestions.length === 0) {
        setError('Выберите хотя бы один вопрос');
        return;
      }

      const itemData: RoadmapItemCreate = {
        question_ids: selectedQuestions.map((q) => q.id),
        order: itemOrder,
        title: itemTitle.trim(),
        ...(selectedCategory && { category_id: selectedCategory }),
      };

      setSaving(true);
      if (editingItem) {
        await roadmapService.updateRoadmapItem(editingItem.id, itemData);
      } else {
        if (!roadmapDetail) {
          setError('Роадмап не найден');
          return;
        }
        await roadmapService.addRoadmapItem(roadmapDetail.id, itemData);
      }

      handleCloseDialog();
      await loadData();
    } catch (err) {
      console.error('Error saving item:', err);
      setError(apiError(err, 'Не удалось сохранить шаг'));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteItem = async () => {
    if (!deleteTarget) return;
    try {
      setDeleting(true);
      setError(null);
      await roadmapService.deleteRoadmapItem(deleteTarget.id);
      await loadData();
    } catch (err) {
      console.error('Error deleting item:', err);
      setError(apiError(err, 'Не удалось удалить шаг'));
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  const handleMoveItem = async (itemId: string, direction: 'up' | 'down') => {
    try {
      setIsMoving(true);
      setError(null);

      const item = items.find((i) => i.id === itemId);
      if (!item) return;

      const newOrder = direction === 'up' ? item.order - 1 : item.order + 1;
      const swapItem = items.find((i) => i.order === newOrder);
      if (!swapItem) return;

      const updatedItems = items.map((i) => {
        if (i.id === itemId) return { ...i, order: swapItem.order };
        if (i.id === swapItem.id) return { ...i, order: item.order };
        return i;
      });
      updatedItems.sort((a, b) => a.order - b.order);
      setItems(updatedItems);

      await Promise.all([
        roadmapService.updateRoadmapItem(itemId, { order: newOrder }),
        roadmapService.updateRoadmapItem(swapItem.id, { order: item.order }),
      ]);
    } catch (err) {
      console.error('Error moving item:', err);
      setError(apiError(err, 'Не удалось изменить порядок'));
      await loadData();
    } finally {
      setIsMoving(false);
    }
  };

  const categoryLabel = (categoryId: string) => categories.find((cat) => cat && cat.id === categoryId)?.name || 'Неизвестная';

  const renderBody = () => {
    if (isLoading) {
      return (
        <TableRow>
          <TableCell colSpan={COLUMNS} align="center" sx={{ py: 6 }}>
            <CircularProgress size={24} />
          </TableCell>
        </TableRow>
      );
    }
    if (sortedItems.length === 0) {
      return (
        <TableRow>
          <TableCell colSpan={COLUMNS} sx={{ p: 2 }}>
            <EmptyState
              compact
              icon={<StepsIcon />}
              title="Шагов пока нет"
              description="Добавьте первый шаг и выберите для него вопросы."
              action={
                <Button variant="contained" startIcon={<AddIcon />} onClick={() => handleOpenDialog()} disabled={locked}>
                  Добавить шаг
                </Button>
              }
            />
          </TableCell>
        </TableRow>
      );
    }
    return sortedItems.map((item, index) => (
      <TableRow key={item.id} hover>
        <TableCell>
          <Stack direction="row" alignItems="center" spacing={0.25}>
            <Tooltip title="Выше">
              <span>
                <IconButton
                  onClick={() => handleMoveItem(item.id, 'up')}
                  disabled={locked || isMoving || index === 0}
                  aria-label="Переместить выше"
                >
                  <UpIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
            <Typography
              variant="body2"
              sx={{ minWidth: 24, textAlign: 'center', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}
            >
              {item.order}
            </Typography>
            <Tooltip title="Ниже">
              <span>
                <IconButton
                  onClick={() => handleMoveItem(item.id, 'down')}
                  disabled={locked || isMoving || index === sortedItems.length - 1}
                  aria-label="Переместить ниже"
                >
                  <DownIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
          </Stack>
        </TableCell>
        <TableCell sx={{ maxWidth: { xs: 420, lg: 640 } }}>
          <Stack spacing={0.5}>
            {item.question_ids?.map((questionId, qIndex) => {
              const question = questions.find((q) => q.id === questionId);
              return question ? (
                <Typography key={questionId} variant="body2" sx={{ wordBreak: 'break-word' }}>
                  <Box component="span" sx={{ color: 'text.secondary', mr: 0.75 }}>
                    {qIndex + 1}.
                  </Box>
                  {question.title}
                </Typography>
              ) : null;
            })}
          </Stack>
        </TableCell>
        <TableCell>
          {item.category_id ? (
            <CategoryChip name={categoryLabel(item.category_id)} />
          ) : (
            <Typography variant="body2" color="text.secondary">
              Без категории
            </Typography>
          )}
        </TableCell>
        <TableCell>
          <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>
            {formatDate(item.created_at)}
          </Typography>
        </TableCell>
        <TableCell align="right">
          <Stack direction="row" spacing={0.5} justifyContent="flex-end">
            <Tooltip title={editHint(locked, 'Редактировать')}>
              <span>
                <IconButton onClick={() => handleOpenDialog(item)} disabled={locked || isMoving} aria-label="Редактировать">
                  <EditIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
            <Tooltip title={editHint(locked, 'Удалить')}>
              <span>
                <IconButton
                  onClick={() => setDeleteTarget(item)}
                  disabled={locked || isMoving}
                  aria-label="Удалить"
                  sx={{ '&:hover': { color: 'error.main' } }}
                >
                  <DeleteIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
          </Stack>
        </TableCell>
      </TableRow>
    ));
  };

  return (
    <Box>
      <Button variant="text" size="small" startIcon={<ArrowBackIcon />} onClick={onBack} sx={{ mb: 1.5, ml: -1, minHeight: 36 }}>
        К списку роадмапов
      </Button>

      <SectionHeader
        title={roadmap.title}
        count={
          isLoading
            ? roadmap.profession
            : `${roadmap.profession} · ${sortedItems.length} ${plural(sortedItems.length, ['шаг', 'шага', 'шагов'])}`
        }
        action={
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => handleOpenDialog()} disabled={locked}>
            Добавить шаг
          </Button>
        }
      />

      {locked && <ContentManagedNotice file={`content/roadmaps/${roadmap.slug}.yaml`} />}

      {error && !openDialog && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      <TableContainer>
        <Table size="small" sx={{ minWidth: 760 }}>
          <TableHead>
            <TableRow>
              <TableCell sx={{ width: 140 }}>Порядок</TableCell>
              <TableCell>Вопросы</TableCell>
              <TableCell>Категория</TableCell>
              <TableCell>Создан</TableCell>
              <TableCell align="right">Действия</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>{renderBody()}</TableBody>
        </Table>
      </TableContainer>

      <ItemDialog
        open={openDialog}
        editingOrder={editingItem ? editingItem.order : null}
        itemOrder={itemOrder}
        onOrderChange={setItemOrder}
        itemTitle={itemTitle}
        onTitleChange={setItemTitle}
        categories={categories}
        selectedCategory={selectedCategory}
        filterCategory={filterCategory}
        onSelectCategory={handleSelectCategory}
        selectedQuestions={selectedQuestions}
        filteredQuestions={filteredQuestions}
        onToggleQuestion={handleToggleQuestion}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        error={error}
        onClearError={() => setError(null)}
        saving={saving}
        onSave={handleSaveItem}
        onClose={handleCloseDialog}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Удалить шаг?"
        description={
          deleteTarget ? `Шаг №${deleteTarget.order} будет удалён из роадмапа. Это действие нельзя отменить.` : undefined
        }
        confirmText="Удалить"
        danger
        loading={deleting}
        onConfirm={handleDeleteItem}
        onClose={() => setDeleteTarget(null)}
      />
    </Box>
  );
};
