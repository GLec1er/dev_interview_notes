import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  IconButton,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
} from '@mui/material';
import { Add as AddIcon, Category as CategoryIcon, DeleteOutline as DeleteIcon, EditOutlined as EditIcon } from '@mui/icons-material';
import { isAxiosError } from 'axios';
import { categoryService } from '../../../services/categoryService';
import type { Category } from '../../../types';
import { fonts } from '../../../theme/tokens';
import { plural } from '../../../utils/difficulty';
import { ConfirmDialog, EmptyState } from '../../ui';
import { ContentSourceChip, SectionHeader, StatusChip } from '../common';
import { editHint, isContentManaged } from '../contentManaged';
import { CategoryDialog, type CategoryFormData } from './CategoryDialog';

const ITEMS_PER_PAGE = 10;
const COLUMNS = 5;

const EMPTY_FORM: CategoryFormData = { name: '', slug: '', description: '', is_active: true };

const apiError = (err: unknown, fallback: string) => {
  const detail = isAxiosError(err) ? err.response?.data?.detail : undefined;
  return typeof detail === 'string' ? detail : fallback;
};

export const AdminCategories: React.FC = () => {
  const [categories, setCategories] = useState<Category[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [openDialog, setOpenDialog] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [formData, setFormData] = useState<CategoryFormData>(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [updatingIds, setUpdatingIds] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);
  const [deleting, setDeleting] = useState(false);

  const applyCategories = useCallback((data: Awaited<ReturnType<typeof categoryService.getCategories>>) => {
    setCategories(data.items);
    setTotal(data.total ?? data.items.length);
    setError(null);
  }, []);
  const failCategories = useCallback((err: unknown) => {
    console.error('Failed to load categories:', err);
    setError('Не удалось загрузить категории');
  }, []);

  // Повторная загрузка после сохранения или удаления.
  const loadCategories = useCallback(async () => {
    try {
      setIsLoading(true);
      applyCategories(await categoryService.getCategories(1, ITEMS_PER_PAGE, true));
    } catch (err) {
      failCategories(err);
    } finally {
      setIsLoading(false);
    }
  }, [applyCategories, failCategories]);

  // Первая загрузка: state меняется только в колбэках запроса; ответ после размонтирования игнорируется.
  useEffect(() => {
    let ignore = false;
    categoryService
      .getCategories(1, ITEMS_PER_PAGE, true)
      .then((data) => !ignore && applyCategories(data))
      .catch((err) => !ignore && failCategories(err))
      .finally(() => !ignore && setIsLoading(false));
    return () => {
      ignore = true;
    };
  }, [applyCategories, failCategories]);

  const handleOpenDialog = (category?: Category) => {
    if (category) {
      setEditingCategory(category);
      setFormData({
        name: category.name,
        slug: category.slug,
        description: category.description || '',
        is_active: category.is_active,
      });
    } else {
      setEditingCategory(null);
      setFormData(EMPTY_FORM);
    }
    setOpenDialog(true);
  };

  const handleCloseDialog = () => {
    setOpenDialog(false);
    setEditingCategory(null);
    setError(null);
  };

  const handleSave = async () => {
    try {
      setSaving(true);
      setError(null);
      const payload = {
        name: formData.name,
        slug: formData.slug,
        description: formData.description,
        is_active: formData.is_active,
      };
      if (editingCategory) {
        await categoryService.updateCategory(editingCategory.id, payload);
      } else {
        await categoryService.createCategory(payload);
      }
      handleCloseDialog();
      loadCategories();
    } catch (err) {
      setError(apiError(err, 'Не удалось сохранить категорию'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      setDeleting(true);
      setError(null);
      await categoryService.deleteCategory(deleteTarget.id);
      loadCategories();
    } catch (err) {
      setError(apiError(err, 'Не удалось удалить категорию'));
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  const handleToggleActive = async (category: Category) => {
    try {
      setUpdatingIds((prev) => new Set(prev).add(category.id));
      setError(null);

      await categoryService.updateCategory(category.id, {
        name: category.name,
        slug: category.slug,
        description: category.description || '',
        is_active: !category.is_active,
      });

      setCategories((prev) =>
        prev.map((cat) => (cat.id === category.id ? { ...cat, is_active: !cat.is_active } : cat)),
      );
    } catch (err) {
      setError(apiError(err, 'Не удалось изменить статус категории'));
    } finally {
      setUpdatingIds((prev) => {
        const next = new Set(prev);
        next.delete(category.id);
        return next;
      });
    }
  };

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
    if (categories.length === 0) {
      return (
        <TableRow>
          <TableCell colSpan={COLUMNS} sx={{ p: 2 }}>
            <EmptyState
              compact
              icon={<CategoryIcon />}
              title="Категорий пока нет"
              description="Создайте первую категорию, чтобы группировать вопросы."
              action={
                <Button variant="contained" startIcon={<AddIcon />} onClick={() => handleOpenDialog()}>
                  Добавить категорию
                </Button>
              }
            />
          </TableCell>
        </TableRow>
      );
    }
    return categories.map((category) => (
      <TableRow key={category.id} hover>
        <TableCell>
          <Stack direction="row" alignItems="center">
            <Typography variant="body2" sx={{ fontWeight: 500 }}>
              {category.name}
            </Typography>
            {isContentManaged(category) && <ContentSourceChip />}
          </Stack>
        </TableCell>
        <TableCell>
          <Typography variant="body2" color="text.secondary" sx={{ fontFamily: fonts.mono, fontSize: '0.8125rem' }}>
            {category.slug}
          </Typography>
        </TableCell>
        <TableCell>
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ maxWidth: { xs: 280, lg: 560 }, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
          >
            {category.description || '—'}
          </Typography>
        </TableCell>
        <TableCell>
          <Stack direction="row" spacing={1} alignItems="center">
            <Tooltip title={editHint(isContentManaged(category), category.is_active ? 'Деактивировать' : 'Активировать')}>
              <Box sx={{ display: 'inline-flex', alignItems: 'center', minWidth: 58, justifyContent: 'center' }}>
                {updatingIds.has(category.id) ? (
                  <CircularProgress size={20} />
                ) : (
                  <Switch
                    checked={category.is_active}
                    disabled={isContentManaged(category)}
                    onChange={() => handleToggleActive(category)}
                    slotProps={{ input: { 'aria-label': `Статус категории ${category.name}` } }}
                  />
                )}
              </Box>
            </Tooltip>
            <StatusChip active={category.is_active} activeLabel="Активна" inactiveLabel="Неактивна" />
          </Stack>
        </TableCell>
        <TableCell align="right">
          <Stack direction="row" spacing={0.5} justifyContent="flex-end">
            <Tooltip title={editHint(isContentManaged(category), 'Редактировать')}>
              <span>
                <IconButton onClick={() => handleOpenDialog(category)} disabled={isContentManaged(category)} aria-label="Редактировать">
                  <EditIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
            <Tooltip title={editHint(isContentManaged(category), 'Удалить')}>
              <span>
                <IconButton
                  onClick={() => setDeleteTarget(category)}
                  disabled={isContentManaged(category)}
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
      <SectionHeader
        title="Категории"
        count={isLoading ? undefined : `${total} ${plural(total, ['категория', 'категории', 'категорий'])}`}
        action={
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => handleOpenDialog()}>
            Добавить категорию
          </Button>
        }
      />

      {error && !openDialog && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      <TableContainer>
        <Table size="small" sx={{ minWidth: 760 }}>
          <TableHead>
            <TableRow>
              <TableCell>Название</TableCell>
              <TableCell>Slug</TableCell>
              <TableCell>Описание</TableCell>
              <TableCell>Статус</TableCell>
              <TableCell align="right">Действия</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>{renderBody()}</TableBody>
        </Table>
      </TableContainer>

      {!isLoading && total > categories.length && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
          Показаны первые {categories.length} из {total}
        </Typography>
      )}

      <CategoryDialog
        open={openDialog}
        isEditing={Boolean(editingCategory)}
        formData={formData}
        setFormData={setFormData}
        error={error}
        onClearError={() => setError(null)}
        saving={saving}
        onSave={handleSave}
        onClose={handleCloseDialog}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Удалить категорию?"
        description={deleteTarget ? `Категория «${deleteTarget.name}» будет удалена без возможности восстановления.` : undefined}
        confirmText="Удалить"
        danger
        loading={deleting}
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </Box>
  );
};
