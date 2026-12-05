import { useId } from 'react';
import { Box, ButtonBase, FormControl, InputLabel, MenuItem, Select, Typography } from '@mui/material';
import { DIFFICULTIES, DIFFICULTY_LABELS } from '../../utils/difficulty';
import type { Difficulty } from '../../utils/difficulty';
import { useTokens } from '../../theme/tokens';
import type { ListState, Status } from './urlState';

interface SegmentOption<T extends string> {
  value: T;
  label: string;
  count?: number;
  color?: string;
}

interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  options: SegmentOption<T>[];
  onChange: (value: T) => void;
}

/** Ряд переключателей-«таблеток»: один выбран, повторный клик по выбранному сбрасывает на первый вариант. */
export const Segmented = <T extends string>({ label, value, options, onChange }: SegmentedProps<T>) => {
  const { c } = useTokens();
  return (
    <Box role="group" aria-label={label} sx={{ display: 'inline-flex', p: 0.375, gap: 0.25, borderRadius: '9px', bgcolor: c.surface2, border: `1px solid ${c.border}`, maxWidth: '100%', overflowX: 'auto', scrollbarWidth: 'none' }}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <ButtonBase
            key={o.value}
            aria-pressed={active}
            onClick={() => onChange(active ? options[0].value : o.value)}
            sx={{
              flexShrink: 0,
              gap: 0.75,
              px: 1.25,
              height: 30,
              borderRadius: '7px',
              fontSize: '.8125rem',
              fontWeight: active ? 650 : 500,
              color: active ? c.text : c.textMuted,
              bgcolor: active ? c.panel : 'transparent',
              boxShadow: active ? `0 0 0 1px ${c.borderStrong}` : 'none',
              transition: 'background-color .15s, color .15s',
              '&:hover': { color: c.text },
              '&.Mui-focusVisible': { outline: `2px solid ${c.accent}`, outlineOffset: 1 },
            }}
          >
            {o.color && <Box component="span" sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: o.color }} />}
            {o.label}
            {typeof o.count === 'number' && (
              <Box component="span" sx={{ fontSize: '.75rem', color: c.textSubtle, fontVariantNumeric: 'tabular-nums' }}>
                {o.count}
              </Box>
            )}
          </ButtonBase>
        );
      })}
    </Box>
  );
};

export const DifficultyFilter = ({
  value,
  counts,
  onChange,
}: {
  value: ListState['difficulty'];
  counts: Record<Difficulty, number> | null;
  onChange: (value: ListState['difficulty']) => void;
}) => {
  const { difficulty } = useTokens();
  return (
    <Segmented<ListState['difficulty']>
      label="Сложность"
      value={value}
      onChange={onChange}
      options={[
        { value: '', label: 'Любая' },
        ...DIFFICULTIES.map((d) => ({ value: d, label: DIFFICULTY_LABELS[d], count: counts?.[d], color: difficulty[d].fg })),
      ]}
    />
  );
};

export const StatusFilter = ({ value, onChange }: { value: Status; onChange: (value: Status) => void }) => {
  const { c } = useTokens();
  return (
    <Segmented<Status>
      label="Статус изучения"
      value={value === 'todo' ? '' : value}
      onChange={onChange}
      options={[
        { value: '', label: 'Все' },
        { value: 'due', label: 'На сегодня', color: c.accent },
        { value: 'new', label: 'Не начаты', color: c.textSubtle },
        { value: 'review', label: 'Слабые', color: c.warning },
        { value: 'done', label: 'Знаю', color: c.success },
      ]}
    />
  );
};

const SORT_OPTIONS = [
  { value: 'updated_at:desc', label: 'Недавно обновлённые' },
  { value: 'created_at:desc', label: 'Сначала новые' },
  { value: 'created_at:asc', label: 'Сначала старые' },
  { value: 'difficulty:asc', label: 'Сначала лёгкие' },
  { value: 'difficulty:desc', label: 'Сначала сложные' },
  { value: 'title:asc', label: 'По названию А→Я' },
  { value: 'title:desc', label: 'По названию Я→А' },
];

export const SortSelect = ({
  sort,
  dir,
  onChange,
  fullWidth,
}: {
  sort: string;
  dir: ListState['dir'];
  onChange: (sort: string, dir: ListState['dir']) => void;
  fullWidth?: boolean;
}) => {
  const id = useId();
  const value = `${sort}:${dir}`;
  // Ссылка могла прийти с сочетанием, которого нет в списке (например, updated_at:asc): показываем его как есть.
  const options = SORT_OPTIONS.some((o) => o.value === value) ? SORT_OPTIONS : [...SORT_OPTIONS, { value, label: 'Своя сортировка' }];
  return (
    <FormControl size="small" fullWidth={fullWidth} sx={{ minWidth: 210 }}>
      <InputLabel id={id}>Сортировка</InputLabel>
      <Select
        labelId={id}
        label="Сортировка"
        value={value}
        onChange={(e) => {
          const [nextSort, nextDir] = e.target.value.split(':');
          onChange(nextSort, nextDir as ListState['dir']);
        }}
        renderValue={(v) => <Typography component="span" sx={{ fontSize: 'inherit' }}>{options.find((o) => o.value === v)?.label}</Typography>}
      >
        {options.map((o) => (
          <MenuItem key={o.value} value={o.value}>
            {o.label}
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  );
};
