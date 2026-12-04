import { Box, ButtonBase, Skeleton, Tooltip } from '@mui/material';
import type { Category } from '../../types';
import { useTokens } from '../../theme/tokens';
import type { MasterySummary } from './ProgressOverview';

interface CategoryNavProps {
  categories: Category[];
  activeId: string;
  onSelect: (id: string) => void;
  loading: boolean;
  /** Прогресс раздела по id категории; null — статистика ещё не пришла. */
  progress: Map<string, MasterySummary> | null;
  totalCount: number;
  overall: MasterySummary | null;
}

const ProgressLine = ({ summary }: { summary: MasterySummary }) => {
  const { c } = useTokens();
  const w = (n: number) => `${summary.total ? (n / summary.total) * 100 : 0}%`;
  return (
    <Box aria-hidden sx={{ display: 'flex', height: 3, mt: 0.6, borderRadius: 99, overflow: 'hidden', bgcolor: c.track }}>
      <Box sx={{ width: w(summary.passed), bgcolor: c.success }} />
      <Box sx={{ width: w(summary.partial), bgcolor: c.warning }} />
      <Box sx={{ width: w(summary.failed), bgcolor: c.danger }} />
    </Box>
  );
};

const Item = ({
  name,
  count,
  active,
  onClick,
  summary,
}: {
  name: string;
  count: number | undefined;
  active: boolean;
  onClick: () => void;
  summary: MasterySummary | undefined;
}) => {
  const { c } = useTokens();
  const hint = summary ? `Знаю ${summary.passed} из ${summary.total}` : '';
  return (
    <Tooltip title={hint} placement="right" disableInteractive>
      <ButtonBase
        onClick={onClick}
        aria-pressed={active}
        aria-label={`${name}${typeof count === 'number' ? `, ${count}` : ''}${hint ? `. ${hint}` : ''}`}
        sx={{
          display: 'block',
          width: '100%',
          textAlign: 'left',
          px: 1.25,
          py: 0.9,
          mb: 0.25,
          borderRadius: '8px',
          color: active ? c.text : c.textMuted,
          bgcolor: active ? c.accentSoft : 'transparent',
          boxShadow: active ? `inset 2px 0 0 ${c.accent}` : 'none',
          transition: 'background-color .15s, color .15s',
          '&:hover': { bgcolor: active ? c.accentSoft : c.surfaceHover, color: c.text },
          '&.Mui-focusVisible': { outline: `2px solid ${c.accent}`, outlineOffset: -2 },
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1 }}>
          <Box component="span" sx={{ flex: 1, minWidth: 0, fontSize: '.875rem', lineHeight: 1.3, fontWeight: active ? 650 : 500, overflowWrap: 'anywhere' }}>
            {name}
          </Box>
          {typeof count === 'number' && (
            <Box component="span" sx={{ fontSize: '.75rem', color: active ? c.accent : c.textSubtle, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
              {summary && summary.passed > 0 ? `${summary.passed}/${count}` : count}
            </Box>
          )}
        </Box>
        {summary && summary.total > 0 && <ProgressLine summary={summary} />}
      </ButtonBase>
    </Tooltip>
  );
};

/** Боковая навигация по разделам с мини-прогрессом. */
export const CategoryNav = ({ categories, activeId, onSelect, loading, progress, totalCount, overall }: CategoryNavProps) => {
  const { c } = useTokens();
  return (
    <Box component="nav" aria-label="Разделы">
      <Box sx={{ px: 1.25, pb: 1, fontSize: '.7rem', fontWeight: 700, color: c.textSubtle, textTransform: 'uppercase', letterSpacing: '.08em' }}>Разделы</Box>
      <Item name="Все вопросы" count={totalCount || undefined} active={!activeId} onClick={() => onSelect('')} summary={overall ?? undefined} />
      {loading
        ? Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} variant="rounded" height={38} sx={{ mb: 0.5, borderRadius: '8px' }} />)
        : categories.map((cat) => (
            <Item
              key={cat.id}
              name={cat.name}
              count={cat.question_count}
              active={cat.id === activeId}
              onClick={() => onSelect(cat.id)}
              summary={progress?.get(cat.id)}
            />
          ))}
    </Box>
  );
};

/** Разделы на узком экране: горизонтальная лента чипов. */
export const CategoryChips = ({ categories, activeId, onSelect }: Pick<CategoryNavProps, 'categories' | 'activeId' | 'onSelect'>) => {
  const { c } = useTokens();
  const chip = (id: string, label: string, count?: number) => {
    const active = id === activeId;
    return (
      <ButtonBase
        key={id || 'all'}
        onClick={() => onSelect(id)}
        aria-pressed={active}
        sx={{
          flexShrink: 0,
          gap: 0.75,
          px: 1.5,
          height: 34,
          borderRadius: 99,
          fontSize: '.8125rem',
          fontWeight: active ? 650 : 500,
          color: active ? c.accent : c.textMuted,
          bgcolor: active ? c.accentSoft : 'transparent',
          border: `1px solid ${active ? c.accentBorder : c.border}`,
          '&.Mui-focusVisible': { outline: `2px solid ${c.accent}`, outlineOffset: 1 },
        }}
      >
        {label}
        {typeof count === 'number' && <Box component="span" sx={{ fontSize: '.75rem', color: c.textSubtle }}>{count}</Box>}
      </ButtonBase>
    );
  };
  return (
    <Box
      component="nav"
      aria-label="Разделы"
      sx={{ display: 'flex', gap: 0.75, overflowX: 'auto', scrollbarWidth: 'none', mx: { xs: -2, sm: -3 }, px: { xs: 2, sm: 3 }, '&::-webkit-scrollbar': { display: 'none' } }}
    >
      {chip('', 'Все')}
      {categories.map((cat) => chip(cat.id, cat.name, cat.question_count))}
    </Box>
  );
};
