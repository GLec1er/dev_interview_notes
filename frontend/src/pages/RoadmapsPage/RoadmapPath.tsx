import { Box, ButtonBase, Typography, keyframes, useMediaQuery, useTheme } from '@mui/material';
import { Check as CheckIcon, LockOutlined as LockIcon } from '@mui/icons-material';
import { radius, useTokens } from '../../theme/tokens';
import { Seal } from '../../components/achievements/InkStamp';
import { VISA_INK } from '../../components/achievements/passport';
import type { Badge } from '../../components/achievements/achievements';
import type { RoadmapStep } from './roadmapUtils';

const ROW = 128;
const NODE = 56;
/** Горизонтальная позиция узлов «змейки», в процентах ширины. */
const SNAKE = [22, 50, 78, 50];

const pulse = keyframes`
  0% { box-shadow: 0 0 0 0 var(--pulse); }
  70% { box-shadow: 0 0 0 14px transparent; }
  100% { box-shadow: 0 0 0 0 transparent; }
`;

interface RoadmapPathProps {
  steps: RoadmapStep[];
  selectedId: string | null;
  onSelect: (stepId: string) => void;
  /** Финишная медаль — золотой ранг роадмапа. */
  finish: Badge | null;
}

/**
 * Карта маршрута: шаги лежат на извилистой тропе. Пройденные — зелёные, текущий пульсирует,
 * следующие закрыты замком (их можно открыть и посмотреть заранее). В конце — финишная медаль.
 */
export const RoadmapPath = ({ steps, selectedId, onSelect, finish }: RoadmapPathProps) => {
  const { c } = useTokens();
  const theme = useTheme();
  const narrow = useMediaQuery(theme.breakpoints.down('sm'));

  const count = steps.length + (finish ? 1 : 0);
  const xOf = (i: number) => (narrow ? 12 : SNAKE[i % SNAKE.length]);
  const yOf = (i: number) => i * ROW + ROW / 2;
  const height = count * ROW;
  const currentIndex = steps.findIndex((s) => s.status === 'current');
  // Докуда тропа «пройдена»: до текущего шага, либо до конца, если всё закрыто
  const reached = currentIndex === -1 ? count - 1 : currentIndex;

  const segment = (i: number) => {
    const x0 = xOf(i);
    const x1 = xOf(i + 1);
    const y0 = yOf(i);
    const y1 = yOf(i + 1);
    const mid = (y0 + y1) / 2;
    return `M ${x0} ${y0} C ${x0} ${mid}, ${x1} ${mid}, ${x1} ${y1}`;
  };

  return (
    <Box
      component="ol"
      aria-label="Карта маршрута"
      sx={{ position: 'relative', listStyle: 'none', m: 0, p: 0, height, minWidth: 0 }}
    >
      <Box
        component="svg"
        aria-hidden
        viewBox={`0 0 100 ${height}`}
        preserveAspectRatio="none"
        sx={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible' }}
      >
        {Array.from({ length: Math.max(0, count - 1) }).map((_, i) => (
          <path
            key={i}
            d={segment(i)}
            fill="none"
            stroke={i < reached ? c.success : c.borderStrong}
            strokeWidth={i < reached ? 4 : 2}
            strokeDasharray={i < reached ? undefined : '6 8'}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </Box>

      {steps.map((step, i) => {
        const x = xOf(i);
        const labelRight = narrow || x <= 50;
        const selected = step.id === selectedId;
        const locked = step.status === 'future';
        const current = step.status === 'current';
        const done = step.status === 'completed';
        const nodeColor = done ? c.success : current ? c.accent : c.borderStrong;
        return (
          <Box component="li" key={step.id} sx={{ position: 'absolute', left: 0, right: 0, top: i * ROW, height: ROW }}>
            <ButtonBase
              onClick={() => onSelect(step.id)}
              aria-current={selected ? 'step' : undefined}
              aria-label={`Шаг ${i + 1}: ${step.title}. ${done ? 'Пройден' : current ? 'Текущий' : 'Впереди'}, ${step.completed} из ${step.total}`}
              sx={{
                position: 'absolute',
                top: ROW / 2 - NODE / 2,
                left: `calc(${x}% - ${NODE / 2}px)`,
                width: NODE,
                height: NODE,
                borderRadius: '50%',
                display: 'grid',
                placeItems: 'center',
                zIndex: 2,
                color: done ? c.bg : current ? c.accent : c.textSubtle,
                backgroundColor: done ? c.success : c.surface,
                border: `${current ? 3 : 2}px solid ${nodeColor}`,
                outline: selected ? `3px solid ${c.text}` : 'none',
                outlineOffset: 3,
                transition: 'transform .15s ease',
                '&:hover': { transform: 'scale(1.08)' },
                '--pulse': c.accentBorder,
                animation: current ? `${pulse} 2.2s ease-out infinite` : 'none',
                '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
                fontWeight: 800,
                fontSize: '1.05rem',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {done ? <CheckIcon /> : locked ? <LockIcon sx={{ fontSize: 22 }} /> : i + 1}
            </ButtonBase>

            <ButtonBase
              tabIndex={-1}
              aria-hidden
              onClick={() => onSelect(step.id)}
              sx={{
                position: 'absolute',
                top: '50%',
                transform: 'translateY(-50%)',
                ...(labelRight
                  ? { left: `calc(${x}% + ${NODE / 2 + 14}px)`, right: 0, justifyContent: 'flex-start', textAlign: 'left' }
                  : { left: 0, right: `calc(${100 - x}% + ${NODE / 2 + 14}px)`, justifyContent: 'flex-end', textAlign: 'right' }),
                display: 'flex',
                zIndex: 1,
              }}
            >
              <Box
                sx={{
                  maxWidth: 340,
                  px: 1.5,
                  py: 1,
                  borderRadius: `${radius.md}px`,
                  border: `1px solid ${selected ? c.borderStrong : 'transparent'}`,
                  backgroundColor: selected ? c.surface2 : 'transparent',
                  transition: 'background-color .15s ease',
                  '&:hover': { backgroundColor: c.surface2 },
                }}
              >
                <Typography
                  variant="caption"
                  sx={{ display: 'block', fontWeight: 600, color: current ? c.accent : done ? c.success : c.textSubtle }}
                >
                  Шаг {i + 1}
                  {current ? ' · вы здесь' : done ? ' · пройден' : ''}
                </Typography>
                <Typography
                  variant="body2"
                  sx={{ fontWeight: 600, lineHeight: 1.3, color: locked ? c.textMuted : c.text, overflowWrap: 'anywhere' }}
                >
                  {step.title}
                </Typography>
                <Typography variant="caption" sx={{ color: c.textSubtle, fontVariantNumeric: 'tabular-nums' }}>
                  {step.completed}/{step.total}
                </Typography>
              </Box>
            </ButtonBase>
          </Box>
        );
      })}

      {finish && (
        <Box component="li" sx={{ position: 'absolute', left: 0, right: 0, top: steps.length * ROW, height: ROW }}>
          <Box
            sx={{
              position: 'absolute',
              top: ROW / 2 - 36,
              left: `calc(${xOf(steps.length)}% - 36px)`,
              zIndex: 2,
            }}
          >
            <Box sx={{ color: c.textSubtle, borderRadius: '50%', boxShadow: finish.unlocked ? '0 0 22px rgba(232,184,74,.35)' : 'none' }}>
              <Seal ink={VISA_INK.gold} glyph={finish.glyph} unlocked={finish.unlocked} size={72} />
            </Box>
          </Box>
          <Box
            sx={{
              position: 'absolute',
              top: '50%',
              transform: 'translateY(-50%)',
              ...(narrow || xOf(steps.length) <= 50
                ? { left: `calc(${xOf(steps.length)}% + 50px)`, textAlign: 'left' }
                : { right: `calc(${100 - xOf(steps.length)}% + 50px)`, textAlign: 'right' }),
              px: 1.5,
            }}
          >
            <Typography variant="caption" sx={{ display: 'block', fontWeight: 600, color: finish.unlocked ? c.success : c.accent }}>
              {finish.unlocked ? 'Финиш · получено' : 'Финиш'}
            </Typography>
            <Typography variant="body2" sx={{ fontWeight: 700 }}>
              Золотая виза «{finish.title}»
            </Typography>
          </Box>
        </Box>
      )}
    </Box>
  );
};
