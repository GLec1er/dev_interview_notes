import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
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
import {
  Add as AddIcon,
  DeleteOutline as DeleteIcon,
  EditOutlined as EditIcon,
  Map as MapIcon,
  OpenInNew as OpenIcon,
} from '@mui/icons-material';
import { isAxiosError } from 'axios';
import { roadmapService } from '../../../services/roadmapService';
import type { RoadmapListResponse } from '../../../services/roadmapService';
import { fonts } from '../../../theme/tokens';
import { plural } from '../../../utils/difficulty';
import { ConfirmDialog, EmptyState } from '../../ui';
import { ContentSourceChip, SectionHeader, StatusChip } from '../common';
import { editHint, isContentManaged } from '../contentManaged';
import { RoadmapDialog, type RoadmapFormData } from './RoadmapDialog';

const COLUMNS = 7;

const EMPTY_FORM: RoadmapFormData = { title: '', profession: '', description: '', is_active: true };

const apiError = (err: unknown, fallback: string) => {
  const detail = isAxiosError(err) ? err.response?.data?.detail : undefined;
  return typeof detail === 'string' ? detail : fallback;
};

const formatDate = (dateString: string | null) => {
  if (!dateString) return '—';
  return new Date(dateString).toLocaleDateString('ru-RU', { year: 'numeric', month: 'short', day: 'numeric' });
};

const generateSlug = (title: string, profession: string) => {
  const baseSlug = `${profession.toLowerCase().replace(/\s+/g, '-')}-${title.toLowerCase().replace(/\s+/g, '-')}`;
  return baseSlug.replace(/[^a-z0-9-]/g, '');
};

export const AdminRoadmaps = () => {
  const [roadmaps, setRoadmaps] = useState<RoadmapListResponse[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [openDialog, setOpenDialog] = useState(false);
  const [editingRoadmap, setEditingRoadmap] = useState<RoadmapListResponse | null>(null);
  const [formData, setFormData] = useState<RoadmapFormData>(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [updatingIds, setUpdatingIds] = useState<Set<string>>(new Set());
  const [professions, setProfessions] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<RoadmapListResponse | null>(null);
  const [deleting, setDeleting] = useState(false);

  const applyRoadmaps = useCallback((data: RoadmapListResponse[]) => {
    setRoadmaps(data);
    setError(null);
  }, []);
  const failRoadmaps = useCallback((err: unknown) => {
    console.error('Failed to load roadmaps:', err);
    setError('Не удалось загрузить роадмапы. Попробуйте ещё раз.');
  }, []);

  // Повторная загрузка после сохранения или удаления.
  const loadRoadmaps = useCallback(async () => {
    try {
      setIsLoading(true);
      applyRoadmaps(await roadmapService.getAllRoadmaps());
    } catch (err) {
      failRoadmaps(err);
    } finally {
      setIsLoading(false);
    }
  }, [applyRoadmaps, failRoadmaps]);

  // Первая загрузка: state меняется только в колбэках запросов; ответы после размонтирования игнорируются.
  useEffect(() => {
    let ignore = false;
    roadmapService
      .getAllRoadmaps()
      .then((data) => !ignore && applyRoadmaps(data))
      .catch((err) => !ignore && failRoadmaps(err))
      .finally(() => !ignore && setIsLoading(false));
    roadmapService
      .getProfessions()
      .then((data) => !ignore && setProfessions(data))
      .catch((err) => console.error('Failed to load professions:', err));
    return () => {
      ignore = true;
    };
  }, [applyRoadmaps, failRoadmaps]);

  const handleOpenDialog = (roadmap?: RoadmapListResponse) => {
    if (roadmap) {
      setEditingRoadmap(roadmap);
      setFormData({
        title: roadmap.title,
        profession: roadmap.profession,
        description: roadmap.description || '',
        is_active: roadmap.is_active,
      });
    } else {
      setEditingRoadmap(null);
      setFormData(EMPTY_FORM);
    }
    setOpenDialog(true);
  };

  const handleCloseDialog = () => {
    setOpenDialog(false);
    setEditingRoadmap(null);
    setError(null);
  };

  const handleSave = async () => {
    try {
      setError(null);

      if (!formData.title.trim()) {
        setError('Укажите название');
        return;
      }
      if (!formData.profession.trim()) {
        setError('Укажите профессию');
        return;
      }

      setSaving(true);
      const roadmapData = {
        title: formData.title.trim(),
        profession: formData.profession.trim(),
        description: formData.description.trim() || undefined,
        is_active: formData.is_active,
      };

      if (editingRoadmap) {
        await roadmapService.updateRoadmap(editingRoadmap.id, roadmapData);
      } else {
        await roadmapService.createRoadmap(roadmapData);
      }

      handleCloseDialog();
      loadRoadmaps();
    } catch (err) {
      setError(apiError(err, 'Не удалось сохранить роадмап'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      setDeleting(true);
      setError(null);
      await roadmapService.deleteRoadmap(deleteTarget.id);
      loadRoadmaps();
    } catch (err) {
      setError(apiError(err, 'Не удалось удалить роадмап'));
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  const handleToggleActive = async (roadmap: RoadmapListResponse) => {
    try {
      setUpdatingIds((prev) => new Set(prev).add(roadmap.id));
      setError(null);

      await roadmapService.updateRoadmap(roadmap.id, { is_active: !roadmap.is_active });

      setRoadmaps((prev) => prev.map((r) => (r.id === roadmap.id ? { ...r, is_active: !r.is_active } : r)));
    } catch (err) {
      setError(apiError(err, 'Не удалось изменить статус роадмапа'));
    } finally {
      setUpdatingIds((prev) => {
        const next = new Set(prev);
        next.delete(roadmap.id);
        return next;
      });
    }
  };

  const handleViewDetails = (roadmap: RoadmapListResponse) => {
    window.open(`/roadmaps/${roadmap.slug}`, '_blank');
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
    if (roadmaps.length === 0) {
      return (
        <TableRow>
          <TableCell colSpan={COLUMNS} sx={{ p: 2 }}>
            <EmptyState
              compact
              icon={<MapIcon />}
              title="Роадмапов пока нет"
              description="Создайте первый роадмап для профессии."
              action={
                <Button variant="contained" startIcon={<AddIcon />} onClick={() => handleOpenDialog()}>
                  Добавить роадмап
                </Button>
              }
            />
          </TableCell>
        </TableRow>
      );
    }
    return roadmaps.map((roadmap) => (
      <TableRow key={roadmap.id} hover>
        <TableCell sx={{ maxWidth: { xs: 320, lg: 560 } }}>
          <Stack direction="row" alignItems="center">
            <Typography variant="body2" sx={{ fontWeight: 500 }}>
              {roadmap.title}
            </Typography>
            {isContentManaged(roadmap) && <ContentSourceChip />}
          </Stack>
          {roadmap.description && (
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.25 }}>
              {roadmap.description.length > 200 ? `${roadmap.description.substring(0, 200)}…` : roadmap.description}
            </Typography>
          )}
        </TableCell>
        <TableCell>
          <Chip label={roadmap.profession} size="small" />
        </TableCell>
        <TableCell>
          <Typography variant="body2" color="text.secondary" sx={{ fontFamily: fonts.mono, fontSize: '0.8125rem' }}>
            {roadmap.slug}
          </Typography>
        </TableCell>
        <TableCell sx={{ fontVariantNumeric: 'tabular-nums' }}>{roadmap.items_count}</TableCell>
        <TableCell>
          <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>
            {formatDate(roadmap.created_at)}
          </Typography>
        </TableCell>
        <TableCell>
          <Stack direction="row" spacing={1} alignItems="center">
            <Tooltip title={editHint(isContentManaged(roadmap), roadmap.is_active ? 'Деактивировать' : 'Активировать')}>
              <Box sx={{ display: 'inline-flex', alignItems: 'center', minWidth: 58, justifyContent: 'center' }}>
                {updatingIds.has(roadmap.id) ? (
                  <CircularProgress size={20} />
                ) : (
                  <Switch
                    checked={roadmap.is_active}
                    disabled={isContentManaged(roadmap)}
                    onChange={() => handleToggleActive(roadmap)}
                    slotProps={{ input: { 'aria-label': `Статус роадмапа ${roadmap.title}` } }}
                  />
                )}
              </Box>
            </Tooltip>
            <StatusChip active={roadmap.is_active} activeLabel="Активен" inactiveLabel="Неактивен" />
          </Stack>
        </TableCell>
        <TableCell align="right">
          <Stack direction="row" spacing={0.5} justifyContent="flex-end">
            <Tooltip title="Открыть на сайте">
              <IconButton onClick={() => handleViewDetails(roadmap)} aria-label="Открыть на сайте">
                <OpenIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title={editHint(isContentManaged(roadmap), 'Редактировать')}>
              <span>
                <IconButton onClick={() => handleOpenDialog(roadmap)} disabled={isContentManaged(roadmap)} aria-label="Редактировать">
                  <EditIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
            <Tooltip title={editHint(isContentManaged(roadmap), 'Удалить')}>
              <span>
                <IconButton
                  onClick={() => setDeleteTarget(roadmap)}
                  disabled={isContentManaged(roadmap)}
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
        title="Роадмапы"
        count={isLoading ? undefined : `${roadmaps.length} ${plural(roadmaps.length, ['роадмап', 'роадмапа', 'роадмапов'])}`}
        action={
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => handleOpenDialog()}>
            Добавить роадмап
          </Button>
        }
      />

      {error && !openDialog && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      <TableContainer>
        <Table size="small" sx={{ minWidth: 960 }}>
          <TableHead>
            <TableRow>
              <TableCell>Роадмап</TableCell>
              <TableCell>Профессия</TableCell>
              <TableCell>Slug</TableCell>
              <TableCell>Шагов</TableCell>
              <TableCell>Создан</TableCell>
              <TableCell>Статус</TableCell>
              <TableCell align="right">Действия</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>{renderBody()}</TableBody>
        </Table>
      </TableContainer>

      <RoadmapDialog
        open={openDialog}
        meta={
          editingRoadmap
            ? {
                id: editingRoadmap.id,
                slug: editingRoadmap.slug,
                created: formatDate(editingRoadmap.created_at),
                updated: formatDate(editingRoadmap.updated_at),
              }
            : null
        }
        professions={professions}
        formData={formData}
        setFormData={setFormData}
        previewSlug={generateSlug(formData.title || 'title', formData.profession || 'profession')}
        error={error}
        onClearError={() => setError(null)}
        saving={saving}
        onSave={handleSave}
        onClose={handleCloseDialog}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Удалить роадмап?"
        description={
          deleteTarget ? `Роадмап «${deleteTarget.title}» будет удалён. Это действие нельзя отменить.` : undefined
        }
        confirmText="Удалить"
        danger
        loading={deleting}
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </Box>
  );
};
