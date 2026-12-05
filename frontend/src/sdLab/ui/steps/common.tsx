/**
 * Мелочи шагов «Требования», «Оценка» и «API»: цвета потоков и методов, чипы, переход к карточке со вспышкой,
 * подсветка JSON и SQL React-узлами (без innerHTML).
 */
import type { MouseEvent, ReactNode } from 'react';
import { Box } from '@mui/material';
import type { SxProps, Theme } from '@mui/material';
import { fonts, radius, useTokens } from '../../../theme/tokens';
import { jsonTokens, sqlTokens, useLabColors } from './helpers';
import type { Tok } from './helpers';

/* ---------- мелкие элементы ---------- */

/** Пилюля-кнопка: чипы NFR, таблиц и ручек. */
export const Pill = ({
  children,
  onClick,
  color,
  soft,
  dashed,
  title,
  sx,
}: {
  children: ReactNode;
  onClick?: (e: MouseEvent) => void;
  color?: string;
  soft?: string;
  dashed?: boolean;
  title?: string;
  sx?: SxProps<Theme>;
}) => {
  const { c } = useTokens();
  return (
    <Box
      component={onClick ? 'button' : 'span'}
      type={onClick ? 'button' : undefined}
      title={title}
      onClick={onClick}
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.5,
        font: 'inherit',
        fontSize: '0.75rem',
        lineHeight: 1.5,
        px: 1,
        py: 0.15,
        borderRadius: `${radius.pill}px`,
        border: `1px ${dashed ? 'dashed' : 'solid'} ${color || c.border}`,
        bgcolor: soft || c.surface2,
        color: c.text,
        whiteSpace: 'nowrap',
        maxWidth: '100%',
        cursor: onClick ? 'pointer' : 'default',
        transition: 'border-color .15s, background-color .15s',
        ...(onClick && {
          '&:hover': { borderColor: c.accent },
          '&:focus-visible': { outline: `2px solid ${c.accent}`, outlineOffset: 1 },
        }),
        '& svg': { fontSize: 14 },
        ...sx,
      }}
    >
      {children}
    </Box>
  );
};

/** Бейдж метода ручки: GET, POST, WS… «внутри» и INT серые. */
export const Method = ({ m, label }: { m: string; label?: string }) => {
  const { c } = useTokens();
  const { method } = useLabColors();
  const bg = method(m);
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-block',
        minWidth: 52,
        textAlign: 'center',
        fontFamily: fonts.mono,
        fontWeight: 700,
        fontSize: '0.7rem',
        lineHeight: 1,
        px: 0.75,
        py: 0.6,
        borderRadius: `${radius.sm}px`,
        flex: '0 0 auto',
        ...(bg
          ? { bgcolor: bg, color: '#fff' }
          : { bgcolor: c.surface2, color: c.textMuted, border: `1px solid ${c.border}` }),
      }}
    >
      {label || m}
    </Box>
  );
};

/** Путь ручки: параметры {id} другим цветом. */
export const PathText = ({ path, size = '0.84rem' }: { path: string; size?: string }) => {
  const { p } = useLabColors();
  return (
    <Box
      component="code"
      sx={{
        fontFamily: fonts.mono,
        fontSize: size,
        fontWeight: 600,
        wordBreak: 'break-all',
        minWidth: 0,
      }}
    >
      {path.split(/(\{\w+\})/).map((s, i) =>
        /^\{\w+\}$/.test(s) ? (
          <Box component="span" key={i} sx={{ color: p.f2 }}>
            {s}
          </Box>
        ) : (
          s
        ),
      )}
    </Box>
  );
};

/** HTTP-статус: 2xx/3xx зелёный, 4xx красный, 5xx жёлтый. */
export const Status = ({ code, children }: { code: number; children: ReactNode }) => {
  const { c } = useTokens();
  const col = code < 400 ? c.success : code < 500 ? c.danger : c.warning;
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-block',
        fontFamily: fonts.mono,
        fontWeight: 700,
        fontSize: '0.72rem',
        lineHeight: 1,
        px: 0.75,
        py: 0.45,
        borderRadius: `${radius.sm}px`,
        border: `1px solid ${col}`,
        color: col,
        whiteSpace: 'nowrap',
        textTransform: 'none',
        letterSpacing: 0,
      }}
    >
      {children}
    </Box>
  );
};

/** Пункт «термин — пояснение» в карточке (dl внутри карточек NFR и будущих FR). */
export const DefList = ({ items }: { items: [string, ReactNode][] }) => {
  const { c } = useTokens();
  return (
    <Box component="dl" sx={{ m: 0, fontSize: '0.85rem', lineHeight: 1.5 }}>
      {items.map(([k, v]) => (
        <Box key={k} sx={{ mt: 0.9 }}>
          <Box component="dt" sx={{ color: c.textSubtle, fontSize: '0.75rem', fontWeight: 600 }}>
            {k}
          </Box>
          <Box component="dd" sx={{ m: 0, mt: 0.15 }}>
            {v}
          </Box>
        </Box>
      ))}
    </Box>
  );
};

/** Сетка карточек: на телефоне в одну колонку. */
export const CardGrid = ({
  min = 280,
  gap = 1.25,
  children,
  sx,
}: {
  min?: number;
  gap?: number;
  children: ReactNode;
  sx?: SxProps<Theme>;
}) => (
  <Box
    sx={{
      display: 'grid',
      gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, ${min}px), 1fr))`,
      gap,
      ...sx,
    }}
  >
    {children}
  </Box>
);

/** Плитка внутри карточки шага: рамка, скругление, отступы. */
export const Tile = ({
  children,
  id,
  sx,
  dashed,
}: {
  children: ReactNode;
  id?: string;
  sx?: SxProps<Theme>;
  dashed?: boolean;
}) => {
  const { c } = useTokens();
  return (
    <Box
      id={id}
      sx={{
        border: `1px ${dashed ? 'dashed' : 'solid'} ${dashed ? c.borderStrong : c.border}`,
        borderRadius: `${radius.lg}px`,
        p: 1.5,
        minWidth: 0,
        scrollMarginTop: 96,
        ...sx,
      }}
    >
      {children}
    </Box>
  );
};

/* ---------- подсветка кода ---------- */

const useCodeColors = () => {
  const { c } = useTokens();
  const { p, db } = useLabColors();
  return { key: p.f1, str: p.f4, num: db, comment: c.textSubtle };
};

const Highlighted = ({ toks, label }: { toks: Tok[]; label: string }) => {
  const { c } = useTokens();
  const col = useCodeColors();
  return (
    <Box
      component="pre"
      aria-label={label}
      sx={{
        m: 0,
        my: 1,
        p: 1.5,
        bgcolor: c.codeBg,
        border: `1px solid ${c.border}`,
        borderRadius: `${radius.md}px`,
        fontFamily: fonts.mono,
        fontSize: '0.78rem',
        lineHeight: 1.6,
        overflowX: 'auto',
        whiteSpace: 'pre',
        color: c.text,
      }}
    >
      {toks.map(([t, k], i) =>
        k ? (
          <Box
            component="span"
            key={i}
            sx={{
              color: col[k as keyof typeof col],
              fontStyle: k === 'comment' ? 'italic' : undefined,
            }}
          >
            {t}
          </Box>
        ) : (
          t
        ),
      )}
    </Box>
  );
};

export const JsonView = ({ value }: { value: unknown }) => (
  <Highlighted toks={jsonTokens(JSON.stringify(value, null, 2))} label="JSON" />
);
export const SqlView = ({ sql }: { sql: string }) => (
  <Highlighted toks={sqlTokens(sql)} label="SQL" />
);
