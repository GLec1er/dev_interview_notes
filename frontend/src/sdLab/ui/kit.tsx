/**
 * Общие кирпичи шагов лаборатории в стиле InterviewBox: карточка, заголовок шага, вкладки, заметки, вопросы,
 * таблица, код и ползунок. Шаги собираются из них, чтобы глава выглядела одной системой.
 */
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Box, Slider, Stack, Typography } from '@mui/material';
import type { SxProps, Theme } from '@mui/material';
import { ExpandMore } from '@mui/icons-material';
import { fonts, radius, useTokens } from '../../theme/tokens';
import { tidy } from './format';
import { useLab } from './useLab';

export const T = (t: unknown) => tidy(t);

export const LabCard = ({
  children,
  sx,
  id,
  tone,
}: {
  children: ReactNode;
  sx?: SxProps<Theme>;
  id?: string;
  tone?: 'accent' | 'bad' | 'ok';
}) => {
  const { c } = useTokens();
  const border =
    tone === 'accent'
      ? c.accentBorder
      : tone === 'bad'
        ? c.danger
        : tone === 'ok'
          ? c.success
          : c.border;
  return (
    <Box
      component="section"
      id={id}
      sx={{
        bgcolor: c.surface,
        border: `1px solid ${border}`,
        borderRadius: `${radius.lg}px`,
        p: { xs: 2, md: 2.5 },
        minWidth: 0,
        ...(tone === 'bad' && { bgcolor: c.dangerSoft }),
        ...sx,
      }}
    >
      {children}
    </Box>
  );
};

/** Подзаголовок внутри карточки: мелкие капители, как подписи колонок в списках InterviewBox. */
export const GroupTitle = ({
  children,
  first,
  sx,
}: {
  children: ReactNode;
  first?: boolean;
  sx?: SxProps<Theme>;
}) => {
  const { c } = useTokens();
  return (
    <Typography
      component="h4"
      sx={{
        fontSize: '0.72rem',
        fontWeight: 700,
        letterSpacing: '0.06em',
        textTransform: 'uppercase',
        color: c.textSubtle,
        mt: first ? 0 : 2.5,
        mb: 1,
        ...sx,
      }}
    >
      {children}
    </Typography>
  );
};

export const Muted = ({
  children,
  small,
  sx,
}: {
  children: ReactNode;
  small?: boolean;
  sx?: SxProps<Theme>;
}) => (
  <Typography
    color="text.secondary"
    sx={{ fontSize: small ? '0.8rem' : '0.9rem', lineHeight: 1.55, ...sx }}
  >
    {children}
  </Typography>
);

export type NoteLevel = 'info' | 'warn' | 'bad' | 'ok';
export const Note = ({
  lvl = 'info',
  icon,
  children,
  sx,
}: {
  lvl?: NoteLevel;
  icon?: ReactNode;
  children: ReactNode;
  sx?: SxProps<Theme>;
}) => {
  const { c } = useTokens();
  const map = {
    info: [c.info, c.infoSoft],
    warn: [c.warning, c.warningSoft],
    bad: [c.danger, c.dangerSoft],
    ok: [c.success, c.successSoft],
  } as const;
  const [fg, bg] = map[lvl];
  return (
    <Stack
      direction="row"
      spacing={1}
      sx={{
        bgcolor: bg,
        borderLeft: `3px solid ${fg}`,
        borderRadius: `${radius.sm}px`,
        px: 1.5,
        py: 1,
        fontSize: '0.875rem',
        lineHeight: 1.5,
        ...sx,
      }}
    >
      {icon && <Box sx={{ flex: '0 0 auto' }}>{icon}</Box>}
      <Box sx={{ minWidth: 0 }}>{children}</Box>
    </Stack>
  );
};

/** Заголовок шага: номер, название, подпись и вводный абзац; tips — короткие подсказки чипами. */
export const StepHead = ({ intro, tips }: { intro: string; tips?: string[] }) => {
  const { L, st, step } = useLab();
  const { c } = useTokens();
  return (
    <Box component="header" sx={{ mb: 2 }}>
      <Stack direction="row" alignItems="center" spacing={1.25} flexWrap="wrap" useFlexGap>
        <Box
          sx={{
            width: 30,
            height: 30,
            borderRadius: '50%',
            display: 'grid',
            placeItems: 'center',
            bgcolor: c.accent,
            color: c.onAccent,
            fontWeight: 700,
            fontSize: '0.9rem',
          }}
        >
          {st.step + 1}
        </Box>
        <Typography
          component="h2"
          sx={{
            fontSize: { xs: '1.3rem', md: '1.5rem' },
            fontWeight: 700,
            letterSpacing: '-0.01em',
          }}
        >
          {step.title}
        </Typography>
        {step.sub && (
          <Box
            sx={{
              px: 1,
              py: 0.25,
              borderRadius: `${radius.pill}px`,
              bgcolor: c.accentSoft,
              color: c.accent,
              fontSize: '0.78rem',
              fontWeight: 600,
            }}
          >
            {step.sub}
          </Box>
        )}
        <Typography variant="caption" color="text.secondary">
          шаг {st.step + 1} из {L.steps.length}
          {step.tag ? ` · ${step.tag}` : ''}
        </Typography>
      </Stack>
      <Typography sx={{ mt: 1.25, maxWidth: 880, color: c.textMuted, lineHeight: 1.6 }}>
        {T(intro)}
      </Typography>
      {/* во время пробного интервью подсказки скрыты (как body.interview .tips в lab.css) */}
      {tips && !st.interview && (
        <Stack direction="row" flexWrap="wrap" useFlexGap spacing={0.75} sx={{ mt: 1.25 }}>
          {tips.map((t) => (
            <Box
              key={t}
              sx={{
                px: 1,
                py: 0.4,
                borderRadius: `${radius.sm}px`,
                border: `1px dashed ${c.borderStrong}`,
                color: c.textMuted,
                fontSize: '0.78rem',
              }}
            >
              {t}
            </Box>
          ))}
        </Stack>
      )}
    </Box>
  );
};

export interface TabDef {
  id: string;
  label: string;
  n?: number;
  content: ReactNode;
}
/**
 * Вкладки справки: выбранная помнится, пока открыта страница (ключ store).
 * value и onChange нужны, когда вкладку открывает шаг сам (переход к карточке NFR или к таблице): тогда шаг
 * держит выбранную вкладку у себя, а пока value не задан, работает память store.
 */
const tabMemo: Record<string, string> = {};
export const TabCard = ({
  tabs,
  store,
  sx,
  value,
  onChange,
}: {
  tabs: (TabDef | false | null | undefined)[];
  store: string;
  sx?: SxProps<Theme>;
  value?: string;
  onChange?: (id: string) => void;
}) => {
  const list = tabs.filter(Boolean) as TabDef[];
  const [own, setCur] = useState(() =>
    list.some((t) => t.id === tabMemo[store]) ? tabMemo[store] : list[0]?.id,
  );
  const cur = value ?? own;
  const { c } = useTokens();
  if (!list.length) return null;
  const sel = list.find((t) => t.id === cur) || list[0];
  return (
    <LabCard sx={{ p: 0, overflow: 'hidden', ...sx }}>
      <Box
        role="tablist"
        sx={{
          display: 'flex',
          gap: 0.5,
          overflowX: 'auto',
          px: 1,
          pt: 1,
          borderBottom: `1px solid ${c.border}`,
          bgcolor: c.surface2,
        }}
      >
        {list.map((t) => {
          const on = t.id === sel.id;
          return (
            <Box
              key={t.id}
              component="button"
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => {
                tabMemo[store] = t.id;
                setCur(t.id);
                onChange?.(t.id);
              }}
              sx={{
                all: 'unset',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                px: 1.5,
                py: 1,
                fontSize: '0.85rem',
                fontWeight: on ? 650 : 500,
                color: on ? c.text : c.textMuted,
                borderBottom: `2px solid ${on ? c.accent : 'transparent'}`,
                '&:hover': { color: c.text },
                '&:focus-visible': {
                  outline: `2px solid ${c.accent}`,
                  outlineOffset: -2,
                  borderRadius: 1,
                },
              }}
            >
              {t.label}
              {t.n != null && (
                <Box
                  component="em"
                  sx={{
                    fontStyle: 'normal',
                    ml: 0.75,
                    px: 0.6,
                    borderRadius: `${radius.pill}px`,
                    bgcolor: c.surface,
                    color: c.textSubtle,
                    fontSize: '0.72rem',
                  }}
                >
                  {t.n}
                </Box>
              )}
            </Box>
          );
        })}
      </Box>
      <Box role="tabpanel" sx={{ p: { xs: 2, md: 2.5 } }}>
        {sel.content}
      </Box>
    </LabCard>
  );
};

/** Раскрывающийся вопрос: вопросы для повторения, «проверь себя», «как сказать на интервью». */
export const Reveal = ({
  q,
  children,
  defaultOpen,
}: {
  q: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
}) => {
  const { c } = useTokens();
  const [open, setOpen] = useState(!!defaultOpen);
  return (
    <Box sx={{ borderBottom: `1px solid ${c.border}`, '&:last-of-type': { borderBottom: 0 } }}>
      <Box
        component="button"
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        sx={{
          all: 'unset',
          boxSizing: 'border-box',
          cursor: 'pointer',
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          py: 1.1,
          fontWeight: 600,
          fontSize: '0.9rem',
          '&:hover': { color: c.accent },
          '&:focus-visible': { outline: `2px solid ${c.accent}`, borderRadius: 1 },
        }}
      >
        <Box sx={{ flex: 1 }}>{q}</Box>
        <ExpandMore
          sx={{
            fontSize: 18,
            color: c.textSubtle,
            transition: 'transform .15s',
            transform: open ? 'rotate(180deg)' : 'none',
          }}
        />
      </Box>
      {open && (
        <Box sx={{ pb: 1.25, color: c.textMuted, fontSize: '0.9rem', lineHeight: 1.6 }}>
          {children}
        </Box>
      )}
    </Box>
  );
};

export const QuizList = ({ items }: { items: { q: string; a: string }[] }) => (
  <Box>
    {items.map((x) => (
      <Reveal key={x.q} q={T(x.q)}>
        {T(x.a)}
      </Reveal>
    ))}
  </Box>
);

/** Простая таблица: горизонтальная прокрутка на телефоне, шапка капителями. */
export const DataTable = ({
  head,
  rows,
  dense,
}: {
  head?: ReactNode[];
  rows: ReactNode[][];
  dense?: boolean;
}) => {
  const { c } = useTokens();
  const cell = {
    px: 1.25,
    py: dense ? 0.6 : 0.9,
    borderBottom: `1px solid ${c.border}`,
    textAlign: 'left' as const,
    verticalAlign: 'top' as const,
  };
  return (
    <Box sx={{ overflowX: 'auto', my: 1 }}>
      <Box
        component="table"
        sx={{ borderCollapse: 'collapse', width: '100%', fontSize: '0.85rem' }}
      >
        {head && (
          <Box component="thead">
            <Box component="tr">
              {head.map((h, i) => (
                <Box
                  component="th"
                  key={i}
                  sx={{
                    ...cell,
                    color: c.textSubtle,
                    fontWeight: 600,
                    fontSize: '0.72rem',
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {h}
                </Box>
              ))}
            </Box>
          </Box>
        )}
        <Box component="tbody">
          {rows.map((r, i) => (
            <Box component="tr" key={i} sx={{ '&:hover td': { bgcolor: c.surface2 } }}>
              {r.map((v, k) => (
                <Box component="td" key={k} sx={cell}>
                  {v}
                </Box>
              ))}
            </Box>
          ))}
        </Box>
      </Box>
    </Box>
  );
};

export const Code = ({ children, sx }: { children: ReactNode; sx?: SxProps<Theme> }) => {
  const { c } = useTokens();
  return (
    <Box
      component="pre"
      sx={{
        m: 0,
        my: 1,
        p: 1.5,
        bgcolor: c.codeBg,
        border: `1px solid ${c.border}`,
        borderRadius: `${radius.md}px`,
        fontFamily: fonts.mono,
        fontSize: '0.8rem',
        lineHeight: 1.55,
        overflowX: 'auto',
        whiteSpace: 'pre',
        ...sx,
      }}
    >
      {children}
    </Box>
  );
};

export const InlineCode = ({ children }: { children: ReactNode }) => {
  const { c } = useTokens();
  return (
    <Box
      component="code"
      sx={{
        fontFamily: fonts.mono,
        fontSize: '0.82em',
        px: 0.5,
        py: 0.1,
        borderRadius: `${radius.xs}px`,
        bgcolor: c.codeBg,
        border: `1px solid ${c.border}`,
      }}
    >
      {children}
    </Box>
  );
};

/** Ползунок с подписью и значением справа. */
export const RangeRow = ({
  id,
  label,
  value,
  shown,
  min,
  max,
  step,
  onChange,
  hint,
}: {
  id: string;
  label: string;
  value: number;
  shown: string;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  hint?: string;
}) => {
  const { c } = useTokens();
  return (
    <Box sx={{ py: 0.5 }}>
      <Stack direction="row" alignItems="baseline" justifyContent="space-between" spacing={1}>
        <Typography
          component="label"
          htmlFor={`rng-${id}`}
          sx={{ fontSize: '0.85rem', color: c.textMuted }}
        >
          {label}
        </Typography>
        <Typography
          component="output"
          sx={{
            fontWeight: 650,
            fontSize: '0.9rem',
            fontVariantNumeric: 'tabular-nums',
            whiteSpace: 'nowrap',
          }}
        >
          {shown}
        </Typography>
      </Stack>
      <Slider
        size="small"
        id={`rng-${id}`}
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(_e, v) => onChange(v as number)}
        slotProps={{ input: { 'aria-label': label } }}
        sx={{ py: 1.25 }}
      />
      {hint && <Muted small>{hint}</Muted>}
    </Box>
  );
};

/** Цветная точка потока: тот же цвет, что у стрелок на карте. */
export const FlowDot = ({ color, size = 9 }: { color: string; size?: number }) => (
  <Box
    component="i"
    aria-hidden
    sx={{
      display: 'inline-block',
      width: size,
      height: size,
      borderRadius: '50%',
      bgcolor: color,
      flex: '0 0 auto',
    }}
  />
);
