import { useEffect, useRef, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Alert, Box, Button, Container, FormControl, IconButton, InputLabel, MenuItem, Pagination, Select, Snackbar, Stack, Typography } from '@mui/material';
import { Favorite, FavoriteBorderOutlined } from '@mui/icons-material';
import { favoriteService } from '../services/favoriteService';
import { categoryService } from '../services/categoryService';
import { questionCompletionService } from '../services/questionCompletionService';
import type { Category, FavoriteItem } from '../types';
import { DifficultyChip, EmptyState, PageHeader, SearchInput } from '../components/ui';
import { useTokens, wideFrame } from '../theme/tokens';

const LIMIT = 10;
export const FavoritesPage = () => {
  const { c } = useTokens();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [categories, setCategories] = useState<Category[]>([]);
  const [sort, setSort] = useState('added_at');
  const [dir, setDir] = useState('desc');
  const [result, setResult] = useState<{items: FavoriteItem[]; total: number; completed: Set<string>} | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [removed, setRemoved] = useState<FavoriteItem | null>(null);
  const [pending, setPending] = useState<Set<string>>(new Set());
  const locks = useRef(new Set<string>());
  useEffect(() => { categoryService.getCategories(1, 1000, true).then(r => setCategories(r.items)).catch(() => setCategories([])); }, []);
  useEffect(() => { const t = setTimeout(() => { setQuery(search.trim()); setPage(1); }, 300); return () => clearTimeout(t); }, [search]);
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    favoriteService.getFavorites(page, LIMIT, sort, dir, query, category).then(async response => {
      const completed = new Set<string>();
      await Promise.all(response.items.map(async item => {
        try { if ((await questionCompletionService.isQuestionCompleted(item.question_id)).is_completed) completed.add(item.question_id); } catch { /* статус необязателен */ }
      }));
      if (!cancelled) { setResult({ ...response, completed }); setError(''); setLoading(false); }
    }).catch(() => { if (!cancelled) { setError('Не удалось загрузить избранные вопросы. Попробуйте позже.'); setLoading(false); } });
    return () => { cancelled = true; };
  }, [page, sort, dir, query, category, revision]);
  const mutate = async (item: FavoriteItem, restore: boolean) => {
    if (locks.current.has(item.question_id)) return;
    locks.current.add(item.question_id);
    setPending(new Set(locks.current));
    try {
      if (restore) {
        await favoriteService.addToFavorites(item.question_id);
        setRemoved(null);
      } else {
        await favoriteService.removeFromFavorites(item.question_id);
        setRemoved(item);
        setResult(prev => prev ? { ...prev, items: prev.items.filter(row => row.question_id !== item.question_id), total: Math.max(0, prev.total - 1) } : prev);
        if (result && result.items.length === 1 && page > 1) setPage(page - 1);
      }
      setError('');
      setRevision(n => n + 1);
    } catch { setError(restore ? 'Не удалось восстановить вопрос в избранном.' : 'Не удалось удалить вопрос из избранного.'); }
    finally { locks.current.delete(item.question_id); setPending(new Set(locks.current)); }
  };
  return <Container maxWidth={false} sx={{ ...wideFrame, pb: 8 }}>
    <PageHeader title="Избранное" description="Вопросы, к которым вы хотите вернуться" />
    <Stack spacing={2}>
      {error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
        <SearchInput value={search} onChange={setSearch} placeholder="Поиск по избранному" />
        <FormControl size="small" sx={{ minWidth: 180 }}><InputLabel id="favorite-category">Категория</InputLabel><Select labelId="favorite-category" label="Категория" value={category} onChange={e => { setCategory(e.target.value); setPage(1); }}><MenuItem value="">Все категории</MenuItem>{categories.map(cat => <MenuItem value={cat.id} key={cat.id}>{cat.name}</MenuItem>)}</Select></FormControl>
        <FormControl size="small" sx={{ minWidth: 170 }}><InputLabel id="favorite-sort">Сортировка</InputLabel><Select labelId="favorite-sort" label="Сортировка" value={sort} onChange={e => { setSort(e.target.value); setPage(1); }}><MenuItem value="added_at">По дате</MenuItem><MenuItem value="title">По названию</MenuItem><MenuItem value="difficulty">По сложности</MenuItem></Select></FormControl>
        <Button onClick={() => { setDir(dir === 'asc' ? 'desc' : 'asc'); setPage(1); }} aria-label={dir === 'asc' ? 'Сортировать по убыванию' : 'Сортировать по возрастанию'}>{dir === 'asc' ? '↑' : '↓'}</Button>
      </Stack>
      {loading && <Typography role="status">Загрузка…</Typography>}
      {!loading && result && !result.items.length && !error && <EmptyState icon={<FavoriteBorderOutlined />} title={query || category ? 'Ничего не найдено' : 'В избранном пока пусто'} description={query || category ? 'Попробуйте изменить фильтры.' : 'Добавляйте вопросы, чтобы вернуться к ним позже.'} action={<Button component={RouterLink} to="/questions">К вопросам</Button>} />}
      {!!result?.items.length && <Box aria-busy={loading} sx={{ border: `1px solid ${c.border}`, borderRadius: 3, overflow: 'hidden', bgcolor: c.surface }}>
        {result.items.map(item => <Box key={item.favorite_id} sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr) auto', md: 'minmax(0,2fr) minmax(110px,1fr) 120px auto' }, alignItems: 'center', gap: 1, p: 2, borderBottom: `1px solid ${c.border}` }}>
          <Box sx={{ minWidth: 0 }}><Typography component={RouterLink} to={`/questions/${item.question_id}`} sx={{ color: c.text, fontWeight: 650, overflowWrap: 'anywhere' }}>{item.question_title}</Typography><Box sx={{ display: { xs: 'flex', md: 'none' }, gap: 1, alignItems: 'center', flexWrap: 'wrap', mt: 0.5 }}><Typography variant="caption">{item.question_category_name}</Typography><DifficultyChip difficulty={item.question_difficulty} /></Box>{result.completed.has(item.question_id) && <Typography variant="caption" color="success.main">Выполнено</Typography>}</Box>
          <Typography sx={{ display: { xs: 'none', md: 'block' } }} variant="body2">{item.question_category_name || '—'}</Typography><Box sx={{ display: { xs: 'none', md: 'block' } }}><DifficultyChip difficulty={item.question_difficulty} /></Box>
          <IconButton aria-label={`Убрать «${item.question_title}» из избранного`} disabled={pending.has(item.question_id)} onClick={() => mutate(item, false)} sx={{ color: c.danger }}><Favorite /></IconButton>
        </Box>)}
      </Box>}
      {result && result.total > LIMIT && <Pagination count={Math.ceil(result.total / LIMIT)} page={page} disabled={loading} onChange={(_, value) => setPage(value)} />}
    </Stack>
    <Snackbar open={!!removed} autoHideDuration={8000} onClose={() => setRemoved(null)} message="Вопрос удалён из избранного" action={<Button color="inherit" disabled={!!removed && pending.has(removed.question_id)} onClick={() => removed && mutate(removed, true)}>Отменить</Button>} />
  </Container>;
};
