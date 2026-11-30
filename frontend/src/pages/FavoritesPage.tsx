import { useEffect, useState } from 'react';
import type { ChangeEvent } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import {
  Alert,
  Button,
  CircularProgress,
  Container,
  FormControl,
  IconButton,
  InputLabel,
  MenuItem,
  Pagination,
  Select,
  Skeleton,
  Stack,
  Tooltip,
  Typography,
  useMediaQuery,
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import {
  ArrowDownwardOutlined,
  ArrowUpwardOutlined,
  Favorite,
  FavoriteBorderOutlined,
  RefreshOutlined,
} from '@mui/icons-material';
import { favoriteService } from '../services/favoriteService';
import { questionCompletionService } from '../services/questionCompletionService';
import type { FavoriteItem } from '../types';
import { ConfirmDialog, EmptyState, PageHeader, QuestionCard } from '../components/ui';
import { radius, useTokens } from '../theme/tokens';
import { plural } from '../utils/difficulty';

const ITEMS_PER_PAGE = 6;

const SORT_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'added_at', label: 'По дате добавления' },
  { value: 'difficulty', label: 'По сложности' },
  { value: 'title', label: 'По названию' },
];

interface FavoritesResult {
  key: string;
  paramsKey: string;
  items: FavoriteItem[];
  total: number;
  completed: Set<string>;
}

const formatAddedAt = (value: string) =>
  new Date(value).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });

export const FavoritesPage = () => {
  const { c } = useTokens();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  const [page, setPage] = useState(1);
  const [sortBy, setSortBy] = useState<string>('added_at');
  const [sortDir, setSortDir] = useState<string>('desc');
  const [reloadKey, setReloadKey] = useState(0);
  const [result, setResult] = useState<FavoritesResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingRemove, setPendingRemove] = useState<FavoriteItem | null>(null);
  const [isRemoving, setIsRemoving] = useState(false);

  const paramsKey = JSON.stringify([page, sortBy, sortDir]);
  const requestKey = `${paramsKey}:${reloadKey}`;

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const response = await favoriteService.getFavorites(page, ITEMS_PER_PAGE, sortBy, sortDir);

        const completedSet = new Set<string>();
        for (const favorite of response.items) {
          try {
            const completion = await questionCompletionService.isQuestionCompleted(favorite.question_id);
            if (completion.is_completed) completedSet.add(favorite.question_id);
          } catch (err) {
            console.warn(`Не удалось загрузить статус выполнения для вопроса ${favorite.question_id}:`, err);
          }
        }

        if (cancelled) return;
        setResult({ key: requestKey, paramsKey, items: response.items, total: response.total, completed: completedSet });
        setError(null);
      } catch (err) {
        console.error('Ошибка при загрузке избранных:', err);
        if (cancelled) return;
        // Оставляем прежний список на экране, если он был.
        setResult((prev) => ({
          key: requestKey,
          paramsKey,
          items: prev?.items ?? [],
          total: prev?.total ?? 0,
          completed: prev?.completed ?? new Set(),
        }));
        setError('Не удалось загрузить избранные вопросы. Попробуйте позже.');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [page, sortBy, sortDir, paramsKey, requestKey]);

  const isFetching = result?.key !== requestKey;
  const showSkeleton = isFetching && result?.paramsKey !== paramsKey;
  const favorites = result?.items ?? [];
  const total = result?.total ?? 0;
  const totalPages = Math.ceil(total / ITEMS_PER_PAGE);

  const handlePageChange = (_: ChangeEvent<unknown>, value: number) => {
    setPage(value);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSortByChange = (value: string) => {
    setSortBy(value);
    setSortDir('desc');
    setPage(1);
  };

  const handleSortDirToggle = () => {
    setSortDir(sortDir === 'asc' ? 'desc' : 'asc');
    setPage(1);
  };

  const handleRefresh = () => setReloadKey((prev) => prev + 1);

  const handleRemoveFavorite = async (questionId: string) => {
    try {
      await favoriteService.removeFromFavorites(questionId);
      const remaining = favorites.filter((f) => f.question_id !== questionId);
      const nextTotal = Math.max(0, total - 1);
      setResult((prev) => {
        if (!prev) return prev;
        const completed = new Set(prev.completed);
        completed.delete(questionId);
        return { ...prev, items: remaining, total: nextTotal, completed };
      });
      // Страница опустела, а на сервере ещё есть вопросы: подтягиваем соседнюю страницу.
      if (remaining.length === 0 && nextTotal > 0) {
        if (page > 1) setPage(page - 1);
        else handleRefresh();
      }
    } catch (err) {
      console.error('Ошибка при удалении из избранного:', err);
      setError('Не удалось удалить вопрос из избранного. Попробуйте позже.');
    }
  };

  const handleConfirmRemove = async () => {
    if (!pendingRemove) return;
    setIsRemoving(true);
    await handleRemoveFavorite(pendingRemove.question_id);
    setIsRemoving(false);
    setPendingRemove(null);
  };

  const description =
    result && total > 0
      ? `${total} ${plural(total, ['вопрос', 'вопроса', 'вопросов'])} в избранном`
      : 'Вопросы, к которым вы хотите вернуться';

  const iconButtonSx = {
    width: 36,
    height: 36,
    border: `1px solid ${c.border}`,
    borderRadius: `${radius.md}px`,
    color: c.textMuted,
    '&:hover': { borderColor: c.borderStrong, color: c.text },
  };

  return (
    <Container maxWidth="lg" sx={{ pb: { xs: 6, md: 10 } }}>
      <PageHeader
        title="Избранное"
        description={description}
        actions={
          <Tooltip title="Обновить список">
            <span>
              <IconButton onClick={handleRefresh} disabled={isFetching} aria-label="Обновить список" sx={iconButtonSx}>
                {isFetching && !showSkeleton ? (
                  <CircularProgress size={16} color="inherit" />
                ) : (
                  <RefreshOutlined sx={{ fontSize: 18 }} />
                )}
              </IconButton>
            </span>
          </Tooltip>
        }
      />

      <Stack spacing={2}>
        {error && (
          <Alert severity="error" onClose={() => setError(null)}>
            {error}
          </Alert>
        )}

        {(total > 0 || favorites.length > 0) && (
          <Stack direction="row" spacing={1} alignItems="center">
            <FormControl size="small" sx={{ minWidth: { xs: 0, sm: 220 }, flex: { xs: 1, sm: '0 0 auto' } }}>
              <InputLabel id="favorites-sort-label">Сортировка</InputLabel>
              <Select
                labelId="favorites-sort-label"
                label="Сортировка"
                value={sortBy}
                onChange={(e) => handleSortByChange(e.target.value)}
              >
                {SORT_OPTIONS.map((option) => (
                  <MenuItem key={option.value} value={option.value}>
                    {option.label}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <Tooltip title={sortDir === 'desc' ? 'По убыванию' : 'По возрастанию'}>
              <IconButton
                onClick={handleSortDirToggle}
                aria-label={sortDir === 'desc' ? 'Сортировать по возрастанию' : 'Сортировать по убыванию'}
                sx={{ ...iconButtonSx, width: 40, height: 40 }}
              >
                {sortDir === 'desc' ? (
                  <ArrowDownwardOutlined sx={{ fontSize: 18 }} />
                ) : (
                  <ArrowUpwardOutlined sx={{ fontSize: 18 }} />
                )}
              </IconButton>
            </Tooltip>
          </Stack>
        )}

        {showSkeleton ? (
          <Stack spacing={1.25}>
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} variant="rounded" height={92} sx={{ borderRadius: `${radius.lg}px` }} />
            ))}
          </Stack>
        ) : favorites.length === 0 ? (
          !error && (
            <EmptyState
              icon={<FavoriteBorderOutlined />}
              title="В избранном пока пусто"
              description="Добавляйте вопросы в избранное, чтобы вернуться к ним позже."
              action={
                <Button variant="contained" component={RouterLink} to="/questions">
                  К вопросам
                </Button>
              }
            />
          )
        ) : (
          <Stack spacing={1.25}>
            {favorites.map((favorite) => (
              <QuestionCard
                key={favorite.favorite_id}
                question={{
                  id: favorite.question_id,
                  title: favorite.question_title,
                  difficulty: favorite.question_difficulty,
                  is_completed: result?.completed.has(favorite.question_id),
                }}
                to={`/questions/${favorite.question_id}`}
                footer={
                  <Typography variant="caption" color="text.secondary">
                    Добавлено {formatAddedAt(favorite.added_at)}
                  </Typography>
                }
                actions={
                  <Tooltip title="Убрать из избранного">
                    <IconButton
                      onClick={() => setPendingRemove(favorite)}
                      aria-label="Убрать из избранного"
                      sx={{ width: 36, height: 36, color: c.danger }}
                    >
                      <Favorite sx={{ fontSize: 18 }} />
                    </IconButton>
                  </Tooltip>
                }
              />
            ))}
          </Stack>
        )}

        {!showSkeleton && favorites.length > 0 && totalPages > 1 && (
          <Stack direction="row" justifyContent="center" sx={{ pt: 1 }}>
            <Pagination
              count={totalPages}
              page={page}
              onChange={handlePageChange}
              shape="rounded"
              siblingCount={isMobile ? 0 : 1}
              boundaryCount={1}
              sx={{ '& .MuiPaginationItem-root': { minWidth: 36, height: 36 } }}
            />
          </Stack>
        )}
      </Stack>

      <ConfirmDialog
        open={pendingRemove !== null}
        title="Убрать из избранного?"
        description={pendingRemove ? `Вопрос «${pendingRemove.question_title}» исчезнет из избранного.` : undefined}
        confirmText="Убрать"
        danger
        loading={isRemoving}
        onConfirm={handleConfirmRemove}
        onClose={() => setPendingRemove(null)}
      />
    </Container>
  );
};
