import { useState } from 'react';
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  InputLabel,
  ListSubheader,
  MenuItem,
  Select,
  Stack,
  TextField,
} from '@mui/material';
import { BookmarkAddOutlined, DeleteOutline } from '@mui/icons-material';
import { feedQuery, useDeleteSearch, useSaveSearch, useSearches } from '../../queries/jobs';
import type { FeedQuery, JobFilters } from '../../types/jobs';
import { errorText } from '../BillingPage/format';
import { DEFAULT_FILTERS } from './format';

/** Готовые поиски VacPar. */
const PRESETS: { id: string; name: string; filters: Partial<JobFilters> }[] = [
  {
    id: 'preset-eu-visa',
    name: 'Европа с визовой поддержкой',
    filters: { view: 'move', regions: ['eu'], move_axis: 'visa' },
  },
  {
    id: 'preset-ca-python',
    name: 'Канада · Python Backend',
    filters: { regions: ['ca'], q: 'python backend' },
  },
  { id: 'preset-backend', name: 'Роли · Python Backend и API', filters: { roles: ['backend'] } },
  { id: 'preset-platform', name: 'Роли · Platform и DevTools', filters: { roles: ['platform'] } },
  { id: 'preset-data', name: 'Роли · Data Engineering', filters: { roles: ['data'] } },
  { id: 'preset-ai', name: 'Роли · Applied AI', filters: { roles: ['applied-ai'] } },
  { id: 'preset-fx', name: 'Валютная удалёнка', filters: { view: 'fx' } },
];

/** Фильтры сохранённого поиска → фильтры ленты. */
const fromQuery = (f: FeedQuery): JobFilters => ({
  ...DEFAULT_FILTERS,
  q: f.q ?? '',
  regions: f.regions,
  countries: f.countries ?? [],
  workplace: f.workplace,
  roles: f.roles,
  companies: f.companies,
  min_score: f.min_score,
  with_salary: f.with_salary,
  mobility: f.mobility,
  view: f.view,
  move_axis: f.move_axis ?? '',
  currency: f.currency ?? '',
  sort: f.sort,
  personal: f.personal ?? false,
});

/** Выбор готового или своего поиска, сохранение текущих фильтров. */
export const Searches = ({
  filters,
  onApply,
}: {
  filters: JobFilters;
  onApply: (f: JobFilters) => void;
}) => {
  const searches = useSearches();
  const save = useSaveSearch();
  const remove = useDeleteSearch();
  const [selected, setSelected] = useState('');
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const own = searches.data ?? [];
  const mine = own.find((s) => s.id === selected);

  const choose = (id: string) => {
    setSelected(id);
    const preset = PRESETS.find((p) => p.id === id);
    // Готовый поиск — вся лента, без ответов подбора
    if (preset) onApply({ ...DEFAULT_FILTERS, ...preset.filters, personal: false, sort: filters.sort });
    const search = own.find((s) => s.id === id);
    if (search) onApply(fromQuery(search.filters));
  };

  const submit = () =>
    save.mutate(
      { name: name.trim(), filters: feedQuery(filters) },
      {
        onSuccess: (s) => {
          setSelected(s.id);
          setNaming(false);
          setName('');
        },
      },
    );

  return (
    <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" alignItems="center">
      <FormControl size="small" sx={{ minWidth: 260 }}>
        <InputLabel id="jobs-search">Сохранённый поиск</InputLabel>
        <Select
          labelId="jobs-search"
          label="Сохранённый поиск"
          value={selected}
          onChange={(e) => choose(e.target.value)}
        >
          <ListSubheader>Готовые</ListSubheader>
          {PRESETS.map((p) => (
            <MenuItem key={p.id} value={p.id}>
              {p.name}
            </MenuItem>
          ))}
          {own.length > 0 && <ListSubheader>Мои</ListSubheader>}
          {own.map((s) => (
            <MenuItem key={s.id} value={s.id}>
              {s.name}
            </MenuItem>
          ))}
        </Select>
      </FormControl>
      <Button size="small" startIcon={<BookmarkAddOutlined />} onClick={() => setNaming(true)}>
        Сохранить поиск
      </Button>
      {mine && (
        <Button
          size="small"
          color="inherit"
          startIcon={<DeleteOutline />}
          disabled={remove.isPending}
          onClick={() => remove.mutate(mine.id, { onSuccess: () => setSelected('') })}
        >
          Удалить «{mine.name}»
        </Button>
      )}

      <Dialog open={naming} onClose={() => setNaming(false)} fullWidth maxWidth="xs">
        <DialogTitle>Сохранить поиск</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            margin="dense"
            label="Название"
            value={name}
            onChange={(e) => setName(e.target.value)}
            slotProps={{ htmlInput: { maxLength: 80 } }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && name.trim()) submit();
            }}
          />
          {save.isError && (
            <Alert severity="error" sx={{ mt: 1 }}>
              {errorText(save.error, 'Не удалось сохранить поиск')}
            </Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setNaming(false)}>Отмена</Button>
          <Button variant="contained" disabled={!name.trim() || save.isPending} onClick={submit}>
            Сохранить
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
};
