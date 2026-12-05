import { Box, Tooltip } from '@mui/material';
import { radius, useTokens } from '../../theme/tokens';
import type { ScorePart } from '../../types/jobs';
import { companyColors, monogram, scoreColor } from './format';

/**
 * Монограмма компании в цвете, стабильном для названия.
 * Логотипы со сторонних сервисов не грузим: это запрос к третьей стороне на каждый показ.
 */
export const CompanyAvatar = ({ name, size = 44 }: { name: string; size?: number }) => {
  const { mode } = useTokens();
  return (
    <Box
      aria-hidden
      sx={{
        width: size,
        height: size,
        flexShrink: 0,
        display: 'grid',
        placeItems: 'center',
        borderRadius: `${size >= 56 ? radius.xl : radius.lg}px`,
        background: companyColors(name, mode).fill,
        color: '#fff',
        fontWeight: 700,
        fontSize: Math.round(size * 0.4),
        letterSpacing: '-0.02em',
        boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.14)',
        userSelect: 'none',
      }}
    >
      {monogram(name)}
    </Box>
  );
};

/** Кольцо-индикатор 0–100 с числом в центре. */
export const Ring = ({
  value,
  color,
  size = 56,
  caption,
  label,
}: {
  value: number | null;
  color: string;
  size?: number;
  caption?: string;
  label: string;
}) => {
  const { c } = useTokens();
  const stroke = size >= 72 ? 6 : 4;
  const r = (size - stroke) / 2;
  const len = 2 * Math.PI * r;
  const part = Math.max(0, Math.min(100, value ?? 0)) / 100;
  return (
    <Box
      aria-label={label}
      role="img"
      sx={{ position: 'relative', width: size, height: size, flexShrink: 0 }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        style={{ transform: 'rotate(-90deg)', display: 'block' }}
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={c.border}
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${len * part} ${len}`}
        />
      </svg>
      <Box
        aria-hidden
        sx={{
          position: 'absolute',
          inset: 0,
          display: 'grid',
          placeItems: 'center',
          alignContent: 'center',
          lineHeight: 1,
          color,
        }}
      >
        <Box
          component="span"
          sx={{ fontSize: Math.round(size * 0.34), fontWeight: 750, letterSpacing: '-0.03em' }}
        >
          {value == null ? '—' : value}
        </Box>
        {caption && (
          <Box
            component="span"
            sx={{ fontSize: size >= 72 ? 11 : 9, mt: 0.25, color: c.textSubtle, fontWeight: 500 }}
          >
            {caption}
          </Box>
        )}
      </Box>
    </Box>
  );
};

export const ScoreRing = ({ score, size }: { score: number; size?: number }) => {
  const { c } = useTokens();
  return (
    <Tooltip title="Score VacPar: бонусы за слова в названии и навыки, штрафы за ограничения. В ленту попадают вакансии от 20.">
      <Box sx={{ position: 'relative', zIndex: 1 }}>
        <Ring
          value={score}
          color={scoreColor(score, c)}
          size={size}
          caption="score"
          label={`score ${score}`}
        />
      </Box>
    </Tooltip>
  );
};

/** Слагаемое score: «+15 Python в названии», штрафы — предупреждающим цветом. */
export const ScorePill = ({ part }: { part: ScorePart }) => {
  const { c } = useTokens();
  const negative = part.points < 0;
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        alignItems: 'baseline',
        px: 0.875,
        py: 0.25,
        fontSize: 12,
        lineHeight: 1.5,
        borderRadius: `${radius.pill}px`,
        border: `1px solid ${negative ? c.warning : c.border}`,
        color: negative ? c.warning : c.text,
        backgroundColor: negative ? c.warningSoft : c.surface2,
        whiteSpace: 'nowrap',
      }}
    >
      {part.points ? (
        <Box
          component="span"
          sx={{
            fontWeight: 700,
            mr: 0.5,
            color: negative ? c.warning : c.success,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {part.points > 0 ? `+${part.points}` : part.points}
        </Box>
      ) : null}
      {part.label}
    </Box>
  );
};
