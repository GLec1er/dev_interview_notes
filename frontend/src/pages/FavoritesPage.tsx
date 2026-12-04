import { useEffect, useRef, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Alert, Box, Button, Container, FormControl, IconButton, InputLabel, MenuItem, Pagination, Select, Skeleton, Snackbar, Stack, Typography } from '@mui/material';
import { Favorite, FavoriteBorderOutlined } from '@mui/icons-material';
import { useFavorites } from '../queries/favorites';
import { useProgress, useToggleFavorite } from '../queries/progress';
import { useCategories } from '../queries/questions';
import type { FavoriteItem, FavoritesResponse } from '../types';
import { DifficultyChip, EmptyState, PageHeader, SearchInput } from '../components/ui';
import { useTokens, wideFrame } from '../theme/tokens';
import { bitSay, pickLine } from '../components/ui/bitVoice';
import { plural } from '../utils/difficulty';

const Q: [string, string, string] = ['вопрос', 'вопроса', 'вопросов'];

const LIMIT = 10;
export const FavoritesPage = () => {
  const { c } = useTokens();
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState('added_at');
  const [dir, setDir] = useState('desc');
  const [actionError, setActionError] = useState('');
  const [removed, setRemoved] = useState<FavoriteItem | null>(null);
  const [pending, setPending] = useState<Set<string>>(new Set());
  const locks = useRef(new Set<string>());
  const categories = useCategories({ includeInactive: true }).data ?? [];
  const toggleFavorite = useToggleFavorite();
  const { completed } = useProgress();
  const list = useFavorites({ page, limit: LIMIT, sort, dir, q: query, categoryId: category });
  const result = list.data;
  const loading = list.isFetching;
  const error = actionError || (list.isError && !result ? 'Не удалось загрузить избранные вопросы. Попробуйте позже.' : '');
  useEffect(() => { const t = setTimeout(() => { setQuery(search.trim()); setPage(1); }, 300); return () => clearTimeout(t); }, [search]);
  // Бит-хранитель полки: здоровается с полкой при входе и комментирует пустой поиск
  const total = result?.total;
  const greeted = useRef(false);
  useEffect(() => {
    if (greeted.current || total === undefined || query || category) return;
    greeted.current = true;
    if (total === 0) bitSay('Полка пока пустая. Жми ♥ на вопросе — я запомню, куда положил.', 'calm');
    else bitSay(pickLine('fav:shelf', [`На полке ${total} ${plural(total, Q)}. Возьми любой и ответь без подсказки.`, `${total} ${plural(total, Q)} ждут реванша. Начни с самого старого.`]), 'focus');
  }, [total, query, category]);
  useEffect(() => {
    if (query && total === 0) bitSay(`По «${query}» на полке пусто. Попробуй слово покороче.`, 'calm', { move: 'shake' });
  }, [query, total]);
  const mutate = async (item: FavoriteItem, restore: boolean) => {
    if (locks.current.has(item.question_id)) return;
    locks.current.add(item.question_id);
    setPending(new Set(locks.current));
    bitSay(restore ? `Вернул «${item.question_title}» на полку!` : `Убрал «${item.question_title}». Передумаешь — внизу есть «Отменить».`, restore ? 'cheer' : 'calm');
    try {
      if (!restore) {
        // Убираем строку сразу; после ответа сервера список всё равно перезапрашивается.
        qc.setQueriesData<FavoritesResponse>({ queryKey: ['favorites'] }, (old) => old && { ...old, items: old.items.filter((row) => row.question_id !== item.question_id), total: Math.max(0, old.total - 1) });
      }
      await toggleFavorite.mutateAsync({ id: item.question_id, on: restore });
      if (restore) setRemoved(null);
      else {
        setRemoved(item);
        if (result && result.items.length === 1 && page > 1) setPage(page - 1);
      }
      setActionError('');
    } catch {
      setActionError(restore ? 'Не удалось восстановить вопрос в избранном.' : 'Не удалось удалить вопрос из избранного.');
      void qc.invalidateQueries({ queryKey: ['favorites'] });
    }
    finally { locks.current.delete(item.question_id); setPending(new Set(locks.current)); }
  };
  return <Container maxWidth={false} sx={{ ...wideFrame, pb: 8 }}>
    <PageHeader title="Избранное" description="Вопросы, к которым вы хотите вернуться" />
    <Stack spacing={2}>
      {error && <Alert severity="error" onClose={() => setActionError('')}>{error}</Alert>}
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
        <SearchInput value={search} onChange={setSearch} placeholder="Поиск по избранному" />
        <FormControl size="small" sx={{ minWidth: 180 }}><InputLabel id="favorite-category">Категория</InputLabel><Select labelId="favorite-category" label="Категория" value={category} onChange={e => { setCategory(e.target.value); setPage(1); }}><MenuItem value="">Все категории</MenuItem>{categories.map(cat => <MenuItem value={cat.id} key={cat.id}>{cat.name}</MenuItem>)}</Select></FormControl>
        <FormControl size="small" sx={{ minWidth: 170 }}><InputLabel id="favorite-sort">Сортировка</InputLabel><Select labelId="favorite-sort" label="Сортировка" value={sort} onChange={e => { setSort(e.target.value); setPage(1); }}><MenuItem value="added_at">По дате</MenuItem><MenuItem value="title">По названию</MenuItem><MenuItem value="difficulty">По сложности</MenuItem></Select></FormControl>
        <Button onClick={() => { setDir(dir === 'asc' ? 'desc' : 'asc'); setPage(1); }} aria-label={dir === 'asc' ? 'Сортировать по убыванию' : 'Сортировать по возрастанию'}>{dir === 'asc' ? '↑' : '↓'}</Button>
      </Stack>
      {list.isPending && <Box role="status" aria-label="Загрузка" aria-busy>{[0, 1, 2, 3].map((i) => <Skeleton key={i} variant="rounded" height={64} sx={{ mb: 1 }} />)}</Box>}
      {!list.isFetching && result && !result.items.length && !error && <EmptyState icon={<FavoriteBorderOutlined />} title={query || category ? 'Ничего не найдено' : 'В избранном пока пусто'} description={query || category ? 'Попробуйте изменить фильтры.' : 'Добавляйте вопросы, чтобы вернуться к ним позже.'} action={<Button component={RouterLink} to="/questions">К вопросам</Button>} />}
      {!!result?.items.length && <Box aria-busy={loading} sx={{ border: `1px solid ${c.border}`, borderRadius: 3, overflow: 'hidden', bgcolor: c.surface }}>
        {result.items.map(item => <Box key={item.favorite_id} sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr) auto', md: 'minmax(0,2fr) minmax(110px,1fr) 120px auto' }, alignItems: 'center', gap: 1, p: 2, borderBottom: `1px solid ${c.border}` }}>
          <Box sx={{ minWidth: 0 }}><Typography component={RouterLink} to={`/questions/${item.question_id}`} sx={{ color: c.text, fontWeight: 650, overflowWrap: 'anywhere' }}>{item.question_title}</Typography><Box sx={{ display: { xs: 'flex', md: 'none' }, gap: 1, alignItems: 'center', flexWrap: 'wrap', mt: 0.5 }}><Typography variant="caption">{item.question_category_name}</Typography><DifficultyChip difficulty={item.question_difficulty} /></Box>{completed.has(item.question_id) && <Typography variant="caption" color="success.main">Выполнено</Typography>}</Box>
          <Typography sx={{ display: { xs: 'none', md: 'block' } }} variant="body2">{item.question_category_name || '—'}</Typography><Box sx={{ display: { xs: 'none', md: 'block' } }}><DifficultyChip difficulty={item.question_difficulty} /></Box>
          <IconButton aria-label={`Убрать «${item.question_title}» из избранного`} disabled={pending.has(item.question_id)} onClick={() => mutate(item, false)} sx={{ color: c.danger }}><Favorite /></IconButton>
        </Box>)}
      </Box>}
      {result && result.total > LIMIT && <Pagination count={Math.ceil(result.total / LIMIT)} page={page} disabled={loading} onChange={(_, value) => setPage(value)} />}
    </Stack>
    <Snackbar open={!!removed} autoHideDuration={8000} onClose={() => setRemoved(null)} message="Вопрос удалён из избранного" action={<Button color="inherit" disabled={!!removed && pending.has(removed.question_id)} onClick={() => removed && mutate(removed, true)}>Отменить</Button>} />
  </Container>;
};
