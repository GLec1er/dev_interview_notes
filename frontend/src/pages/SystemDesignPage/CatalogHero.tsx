import { Box, Button, Stack, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import { ArrowForward, ChevronRight } from '@mui/icons-material';
import { Link as RouterLink } from 'react-router-dom';
import { radius, useTokens } from '../../theme/tokens';
import { plural } from '../../utils/difficulty';
import { SD_BOOKS, SD_CHAPTERS } from './chapters';
import type { SdChapter } from './chapters';
import { SD_STEPS, statusOf } from './catalog';
import type { SdChapterProgress } from './catalog';

interface CatalogHeroProps {
  progress: Map<string, SdChapterProgress>;
  resume?: SdChapter;
  techCount: number;
}

const Stat = ({ value, label }: { value: number; label: string }) => (
  <Box>
    <Typography
      sx={{
        fontSize: '1.6rem',
        fontWeight: 700,
        lineHeight: 1.1,
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      {value}
    </Typography>
    <Typography variant="caption" color="text.secondary">
      {label}
    </Typography>
  </Box>
);

/** Шапка каталога: что это, как проходит глава и куда нажать первым. */
export const CatalogHero = ({ progress, resume, techCount }: CatalogHeroProps) => {
  const { c } = useTokens();
  const started = SD_CHAPTERS.filter((ch) => progress.has(ch.dir)).length;
  const done = SD_CHAPTERS.filter((ch) => statusOf(progress.get(ch.dir)) === 'done').length;
  const first = SD_CHAPTERS[0];
  const p = resume && progress.get(resume.dir);

  return (
    <Box
      sx={{
        display: 'grid',
        gap: { xs: 3, md: 5 },
        alignItems: 'center',
        pt: { xs: 3, md: 5 },
        pb: { xs: 3, md: 4 },
        gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1fr) 300px' },
      }}
    >
      <Box>
        <Typography variant="overline" color="text.secondary" sx={{ letterSpacing: '0.12em' }}>
          Симулятор
        </Typography>
        <Typography variant="h3" component="h1" sx={{ fontWeight: 700, mt: 0.5 }}>
          System Design по шагам
        </Typography>
        <Typography color="text.secondary" sx={{ mt: 1.5, maxWidth: 680 }}>
          Выбираешь систему и проходишь её как на интервью. Собираешь архитектуру на карте из
          блоков, двигаешь нагрузку и сразу видишь, где узкое место и чем платишь за решение.
        </Typography>

        <Stack
          component="ol"
          direction="row"
          useFlexGap
          flexWrap="wrap"
          alignItems="center"
          gap={0.5}
          aria-label="Шаги главы"
          sx={{ listStyle: 'none', p: 0, m: 0, mt: 2.5 }}
        >
          {SD_STEPS.map((s, i) => (
            <Stack component="li" key={s} direction="row" alignItems="center" gap={0.5}>
              <Box
                sx={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 0.75,
                  height: 28,
                  pl: 0.5,
                  pr: 1.1,
                  fontSize: '0.78rem',
                  borderRadius: `${radius.pill}px`,
                  border: `1px solid ${c.border}`,
                  backgroundColor: c.surface,
                }}
              >
                <Box
                  component="span"
                  sx={{
                    display: 'grid',
                    placeItems: 'center',
                    width: 20,
                    height: 20,
                    borderRadius: '50%',
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    color: c.accent,
                    backgroundColor: c.accentSoft,
                  }}
                >
                  {i + 1}
                </Box>
                {s}
              </Box>
              {i < SD_STEPS.length - 1 && (
                <ChevronRight aria-hidden sx={{ fontSize: 16, color: c.textSubtle }} />
              )}
            </Stack>
          ))}
        </Stack>

        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mt: 3 }}>
          {resume ? (
            <Button
              component={RouterLink}
              to={`/system-design/${resume.dir}`}
              variant="contained"
              endIcon={<ArrowForward />}
            >
              Продолжить: {resume.title}
              {p ? ` · ${Math.min(p.done, SD_STEPS.length)} из ${SD_STEPS.length}` : ''}
            </Button>
          ) : (
            <Button
              component={RouterLink}
              to={`/system-design/${first.dir}`}
              variant="contained"
              endIcon={<ArrowForward />}
            >
              Начать с {first.title}
            </Button>
          )}
          <Button href="#sd-catalog" variant="outlined">
            Выбрать систему
          </Button>
        </Stack>
      </Box>

      <Box
        sx={{
          p: 2.5,
          borderRadius: `${radius.lg}px`,
          border: `1px solid ${c.border}`,
          background: `linear-gradient(160deg, ${alpha(c.accent, 0.1)}, transparent 60%), ${c.surface}`,
        }}
      >
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 1.5 }}>
          <Stat
            value={SD_CHAPTERS.length}
            label={plural(SD_CHAPTERS.length, ['система', 'системы', 'систем'])}
          />
          <Stat
            value={SD_BOOKS.length}
            label={plural(SD_BOOKS.length, ['направление', 'направления', 'направлений'])}
          />
          <Stat
            value={techCount}
            label={plural(techCount, ['технология', 'технологии', 'технологий'])}
          />
        </Box>
        <Box sx={{ mt: 2, pt: 2, borderTop: `1px solid ${c.border}` }}>
          {started ? (
            <Typography variant="body2" color="text.secondary">
              Начато <b>{started}</b>, пройдено <b>{done}</b> из {SD_CHAPTERS.length}.
            </Typography>
          ) : (
            <Typography variant="body2" color="text.secondary">
              Не знаешь, с чего начать? Первые 13 систем — по книге System Design Interview, Vol. 2.
              Под конкретную роль смотри Data Engineering и AI-системы.
            </Typography>
          )}
        </Box>
      </Box>
    </Box>
  );
};
