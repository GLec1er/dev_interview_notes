import { Link as RouterLink } from 'react-router-dom';
import { Alert, Box, Button, Chip, FormControl, FormControlLabel, InputLabel, LinearProgress, MenuItem, Select, Skeleton, Stack, Switch, Typography } from '@mui/material';
import { OpenInNew, PlaylistAddCheck } from '@mui/icons-material';
import { EmptyState } from '../../components/ui';
import { radius, useTokens } from '../../theme/tokens';
import { useDeleteApplication, useFillQueue, usePreferences, useQueue, useSavePreferences, useSearches, useUpdateApplication } from '../../queries/jobs';
import type { Application } from '../../types/jobs';
import { errorText } from '../BillingPage/format';
import { useJobFilters } from './filters';
import { MatchChip, ScoreChip } from './JobCard';
import { activeFilterCount, fullDate } from './format';

/** Раз в день сервер сам добирает очередь по выбранному сохранённому поиску. */
const AutoQueue = () => {
  const prefs = usePreferences();
  const searches = useSearches();
  const save = useSavePreferences();
  if (!prefs.data) return null;
  const { auto_queue: on, search_id: searchId, last_auto_fill_on: last } = prefs.data;
  const change = (data: { auto_queue: boolean; search_id: string | null }) => save.mutate(data);
  return (
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }} useFlexGap flexWrap="wrap">
      <FormControlLabel
        control={<Switch checked={on} disabled={save.isPending} onChange={(e) => change({ auto_queue: e.target.checked, search_id: searchId })} />}
        label="Добирать очередь каждый день"
      />
      {on && (
        <FormControl size="small" sx={{ minWidth: 240 }}>
          <InputLabel id="jobs-auto-search" shrink>
            По поиску
          </InputLabel>
          {/* displayEmpty + notched: иначе «Вся лента» (пустое значение) не видна */}
          <Select labelId="jobs-auto-search" label="По поиску" displayEmpty notched value={searchId ?? ''} onChange={(e) => change({ auto_queue: true, search_id: e.target.value || null })}>
            <MenuItem value="">Мой подбор</MenuItem>
            {(searches.data ?? []).map((s) => (
              <MenuItem key={s.id} value={s.id}>
                {s.name}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
      )}
      {on && (
        <Typography variant="caption" color="text.secondary">
          {last ? `Последний раз: ${fullDate(last)}` : 'Первый раз — в течение минуты'}. «Мой подбор» — ваши ответы и резюме; свои поиски сохраняются в ленте.
        </Typography>
      )}
      {save.isError && <Alert severity="error">{errorText(save.error, 'Не удалось сохранить настройку')}</Alert>}
    </Stack>
  );
};

const QueueItem = ({ item }: { item: Application }) => {
  const { c } = useTokens();
  const update = useUpdateApplication();
  const remove = useDeleteApplication();
  const busy = update.isPending || remove.isPending;
  return (
    <Box component="article" aria-label={item.title} sx={{ p: 2, border: `1px solid ${c.border}`, borderRadius: `${radius.lg}px`, backgroundColor: c.surface }}>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} justifyContent="space-between" alignItems={{ md: 'center' }}>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
            {item.company}
            {item.posting_closed && ' · вакансия закрыта'}
          </Typography>
          <Typography
            variant="subtitle1"
            sx={{ fontWeight: 650, overflowWrap: 'anywhere', color: 'text.primary', textDecoration: 'none' }}
            {...(item.posting_id ? { component: RouterLink, to: `/jobs/postings/${item.posting_id}` } : {})}
          >
            {item.title}
          </Typography>
          <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" sx={{ mt: 0.75 }}>
            {item.score != null && <ScoreChip score={item.score} />}
            {item.match && <MatchChip percent={item.match.percent} />}
            {item.location && <Chip size="small" variant="outlined" label={item.location} />}
          </Stack>
        </Box>
        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" sx={{ flexShrink: 0 }}>
          <Button size="small" variant="outlined" endIcon={<OpenInNew fontSize="small" />} href={item.apply_url || item.url} target="_blank" rel="noopener noreferrer">
            Открыть форму
          </Button>
          <Button size="small" variant="contained" disabled={busy} onClick={() => update.mutate({ id: item.id, data: { stage: 'applied' } })}>
            Я отправил
          </Button>
          <Button size="small" color="inherit" disabled={busy} onClick={() => remove.mutate(item.id)}>
            Пропустить
          </Button>
        </Stack>
      </Stack>
    </Box>
  );
};

export const QueueTab = () => {
  const queue = useQueue();
  const fill = useFillQueue();
  const [filters] = useJobFilters();

  if (queue.isPending) return <Skeleton variant="rounded" height={200} />;
  if (queue.isError) return <Alert severity="error">Не удалось загрузить очередь.</Alert>;
  const { limit, used_today: used, items } = queue.data;
  const left = Math.max(0, limit - used);
  const filtered = activeFilterCount(filters) > 0 || !!filters.q;
  const scope = filtered ? ' по фильтрам ленты' : filters.personal ? ' из подбора' : '';

  return (
    <Stack spacing={2.5}>
      <Box>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} justifyContent="space-between" alignItems={{ sm: 'center' }}>
          <Box>
            <Typography variant="body2">
              Сегодня взято {used} из {limit}
            </Typography>
            <LinearProgress variant="determinate" value={Math.min(100, (used / Math.max(1, limit)) * 100)} sx={{ mt: 0.75, width: 220, borderRadius: 1 }} />
          </Box>
          <Button variant="contained" startIcon={<PlaylistAddCheck />} disabled={left === 0 || fill.isPending} onClick={() => fill.mutate(filters)}>
            {left === 0 ? 'Лимит на сегодня исчерпан' : `Добрать ${left} лучших${scope}`}
          </Button>
        </Stack>
        <Box sx={{ mt: 1.5 }}>
          <AutoQueue />
        </Box>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          Отклик пока отправляется вручную: откройте форму работодателя, отправьте резюме и нажмите «Я отправил» — вакансия перейдёт в трекер. Автоотклик появится позже.
        </Typography>
      </Box>
      {fill.isError && <Alert severity="warning">{errorText(fill.error, 'Не удалось добрать очередь')}</Alert>}
      {fill.isSuccess && fill.data.items.length === 0 && <Alert severity="info">Подходящих вакансий не нашлось: ослабьте фильтры ленты.</Alert>}
      {items.length === 0 ? (
        <EmptyState
          compact
          icon={<PlaylistAddCheck />}
          title="Очередь пуста"
          description={
            left
              ? `Возьмите до ${left} вакансий на сегодня: кнопкой «Добрать» выше или «В очередь» в ленте. Потом откликайтесь по одной.`
              : 'На сегодня лимит выбран. Завтра очередь можно пополнить снова.'
          }
          action={
            <Button component={RouterLink} to="/jobs" variant="outlined">
              Открыть вакансии
            </Button>
          }
        />
      ) : (
        <Stack spacing={1.5}>
          {items.map((item) => (
            <QueueItem key={item.id} item={item} />
          ))}
        </Stack>
      )}
    </Stack>
  );
};
