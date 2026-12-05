import { Fragment } from 'react';
import { Box, LinearProgress, Stack, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import { ArrowForward, CheckCircle } from '@mui/icons-material';
import { Link as RouterLink } from 'react-router-dom';
import { radius, useTokens } from '../../theme/tokens';
import type { SdChapter } from './chapters';
import { SD_STEPS, statusOf } from './catalog';
import type { SdChapterProgress } from './catalog';
import { TRACKS } from './tracks';

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Подсветка слов поиска в тексте. */
export const Highlight = ({ text, query }: { text: string; query: string }) => {
  const words = query.trim().split(/\s+/).filter(Boolean).map(escapeRe);
  if (!words.length) return <>{text}</>;
  const re = new RegExp(`(${words.join('|')})`, 'gi');
  return (
    <>
      {text.split(re).map((part, i) =>
        i % 2 ? (
          <Box
            key={i}
            component="mark"
            sx={{
              color: 'inherit',
              backgroundColor: (t) => alpha(t.palette.warning.main, 0.28),
              borderRadius: '2px',
            }}
          >
            {part}
          </Box>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
};

interface ChapterCardProps {
  ch: SdChapter;
  progress?: SdChapterProgress;
  query: string;
  activeTech: string;
  onTech: (tech: string) => void;
  /** Показать направление на карточке: список не разбит по направлениям. */
  showTrack?: boolean;
}

export const ChapterCard = ({
  ch,
  progress,
  query,
  activeTech,
  onTech,
  showTrack,
}: ChapterCardProps) => {
  const { c, mode, shadow } = useTokens();
  const track = TRACKS[ch.book];
  const tone = track.tone(c, mode === 'dark');
  const status = statusOf(progress);
  const done = progress?.done ?? 0;
  const q = query.trim().toLowerCase();

  return (
    <Box
      component="article"
      sx={{
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        gap: 1.25,
        height: '100%',
        p: 2.25,
        borderRadius: `${radius.lg}px`,
        border: `1px solid ${c.border}`,
        backgroundColor: c.surface,
        transition: 'border-color .15s ease, box-shadow .15s ease, transform .15s ease',
        '&:hover': {
          borderColor: alpha(tone, 0.55),
          boxShadow: shadow.md,
          transform: 'translateY(-1px)',
        },
        '&:hover .sd-go': { color: tone, gap: 1 },
        '&:focus-within': { borderColor: tone },
      }}
    >
      <Stack direction="row" spacing={1.5} alignItems="flex-start">
        <Box
          aria-hidden
          sx={{
            flex: '0 0 auto',
            display: 'grid',
            placeItems: 'center',
            width: 46,
            height: 46,
            borderRadius: `${radius.md}px`,
            fontWeight: 750,
            fontSize: ch.abbr.length > 2 ? '0.72rem' : '0.85rem',
            letterSpacing: '0.03em',
            color: tone,
            backgroundColor: alpha(tone, 0.12),
            border: `1px solid ${alpha(tone, 0.35)}`,
          }}
        >
          {ch.abbr}
        </Box>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          {/* Ссылка растянута на всю карточку (::after), чипы технологий лежат поверх неё и остаются кнопками. */}
          <Typography
            component={RouterLink}
            to={`/system-design/${ch.dir}`}
            sx={{
              display: 'block',
              fontWeight: 650,
              lineHeight: 1.3,
              color: 'text.primary',
              textDecoration: 'none',
              '&::after': {
                content: '""',
                position: 'absolute',
                inset: 0,
                borderRadius: `${radius.lg}px`,
              },
              '&:focus-visible': { outline: 'none' },
            }}
          >
            <Highlight text={ch.title} query={query} />
          </Typography>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            Глава {ch.n}
            {showTrack && (
              <>
                {' · '}
                <Box component="span" sx={{ color: tone }}>
                  {track.short}
                </Box>
              </>
            )}
          </Typography>
        </Box>
        {status === 'done' && (
          <CheckCircle aria-label="Глава пройдена" sx={{ color: c.success, fontSize: 20 }} />
        )}
      </Stack>

      <Typography variant="body2" sx={{ color: 'text.secondary', flex: 1 }}>
        <Highlight text={ch.about} query={query} />
      </Typography>

      <Stack
        direction="row"
        useFlexGap
        flexWrap="wrap"
        gap={0.5}
        sx={{ position: 'relative', zIndex: 1 }}
      >
        {ch.tech.map((t) => {
          const on = t === activeTech || (!!q && t.toLowerCase().includes(q));
          return (
            <Box
              key={t}
              component="button"
              type="button"
              onClick={() => onTech(t === activeTech ? '' : t)}
              aria-pressed={t === activeTech}
              title={t === activeTech ? 'Снять фильтр' : `Все системы с ${t}`}
              sx={{
                px: 0.75,
                py: 0.125,
                borderRadius: `${radius.xs}px`,
                font: 'inherit',
                fontSize: '0.72rem',
                cursor: 'pointer',
                color: on ? tone : c.textMuted,
                border: `1px solid ${on ? alpha(tone, 0.5) : c.border}`,
                backgroundColor: on ? alpha(tone, 0.1) : alpha(c.text, 0.03),
                '&:hover': { color: c.text, borderColor: c.borderStrong },
              }}
            >
              {t}
            </Box>
          );
        })}
      </Stack>

      <Box sx={{ pt: 0.5 }}>
        {status === 'new' ? (
          <Stack direction="row" alignItems="center" justifyContent="space-between">
            <Typography variant="caption" color="text.secondary">
              {SD_STEPS.length} шагов: от требований до схемы
            </Typography>
            <Stack
              className="sd-go"
              direction="row"
              alignItems="center"
              gap={0.5}
              sx={{
                color: 'text.secondary',
                fontSize: '0.8rem',
                fontWeight: 600,
                transition: 'gap .15s ease, color .15s ease',
              }}
            >
              Начать <ArrowForward sx={{ fontSize: 16 }} />
            </Stack>
          </Stack>
        ) : (
          <Stack spacing={0.75}>
            <Stack direction="row" alignItems="center" justifyContent="space-between">
              <Typography variant="caption" color="text.secondary">
                {status === 'done'
                  ? 'Все шаги пройдены'
                  : `Пройдено ${done} из ${SD_STEPS.length} · шаг «${SD_STEPS[Math.min(progress?.step ?? 0, SD_STEPS.length - 1)]}»`}
              </Typography>
              <Stack
                className="sd-go"
                direction="row"
                alignItems="center"
                gap={0.5}
                sx={{
                  color: tone,
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  transition: 'gap .15s ease',
                }}
              >
                {status === 'done' ? 'Повторить' : 'Продолжить'}{' '}
                <ArrowForward sx={{ fontSize: 16 }} />
              </Stack>
            </Stack>
            <LinearProgress
              variant="determinate"
              value={(Math.min(done, SD_STEPS.length) / SD_STEPS.length) * 100}
              aria-label={`Пройдено ${done} из ${SD_STEPS.length}`}
              sx={{
                height: 4,
                borderRadius: 2,
                backgroundColor: alpha(tone, 0.14),
                '& .MuiLinearProgress-bar': { backgroundColor: tone, borderRadius: 2 },
              }}
            />
          </Stack>
        )}
      </Box>
    </Box>
  );
};
