import { Box, Container, Grid, Stack, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import { Link as RouterLink } from 'react-router-dom';
import { PageHeader } from '../../components/ui';
import { radius, useTokens, wideFrame } from '../../theme/tokens';
import { sdStorageKey } from '../../queries/sdLab';
import { SD_BOOKS, SD_CHAPTERS } from './chapters';
import type { SdChapter } from './chapters';

/** Глава начата в этом браузере (для вошедшего localStorage заполняется с сервера при открытии главы). */
const started = (dir: string) => {
  try {
    return localStorage.getItem(sdStorageKey(dir)) !== null;
  } catch {
    return false;
  }
};

const ChapterCard = ({ ch }: { ch: SdChapter }) => {
  const { c } = useTokens();
  return (
    <Box
      component={RouterLink}
      to={`/system-design/${ch.dir}`}
      sx={{
        display: 'flex',
        gap: 2,
        height: '100%',
        p: 2.25,
        textDecoration: 'none',
        color: 'inherit',
        borderRadius: `${radius.lg}px`,
        border: `1px solid ${c.border}`,
        backgroundColor: c.surface,
        transition: 'border-color .15s ease, transform .15s ease',
        '&:hover': { borderColor: c.accentBorder, transform: 'translateY(-1px)' },
      }}
    >
      <Box
        sx={{
          flex: '0 0 auto',
          display: 'grid',
          placeItems: 'center',
          width: 48,
          height: 48,
          borderRadius: `${radius.md}px`,
          fontWeight: 700,
          fontSize: '0.85rem',
          letterSpacing: '0.02em',
          color: c.accent,
          backgroundColor: c.accentSoft,
          border: `1px solid ${c.accentBorder}`,
        }}
      >
        {ch.abbr}
      </Box>
      <Stack spacing={0.75} sx={{ minWidth: 0 }}>
        <Stack direction="row" spacing={1} alignItems="baseline" useFlexGap flexWrap="wrap">
          <Typography sx={{ fontWeight: 650 }}>{ch.title}</Typography>
          <Typography variant="caption" color="text.secondary">
            Глава {ch.n}
            {started(ch.dir) ? ' · начата' : ''}
          </Typography>
        </Stack>
        <Typography variant="body2" color="text.secondary">
          {ch.about}
        </Typography>
        <Stack direction="row" useFlexGap flexWrap="wrap" gap={0.5}>
          {ch.tech.map((t) => (
            <Box
              key={t}
              component="span"
              sx={{
                px: 0.75,
                borderRadius: `${radius.xs}px`,
                fontSize: '0.72rem',
                color: c.textMuted,
                border: `1px solid ${c.border}`,
                backgroundColor: alpha(c.text, 0.03),
              }}
            >
              {t}
            </Box>
          ))}
        </Stack>
      </Stack>
    </Box>
  );
};

export const SystemDesignPage = () => (
  <Container maxWidth={false} sx={{ ...wideFrame, pb: { xs: 6, md: 10 } }}>
    <PageHeader
      eyebrow="Симулятор"
      title="System Design"
      description="Каждая глава проходит путь как на интервью: требования, оценка нагрузки, API и данные, схема на карте, углубление и итог. Двигаешь нагрузку и сразу видишь, где узкое место."
    />
    <Stack spacing={5}>
      {SD_BOOKS.map((b) => (
        <Box component="section" key={b.id} aria-labelledby={`sd-book-${b.id}`}>
          <Typography id={`sd-book-${b.id}`} variant="h6" component="h2" sx={{ mb: 0.5 }}>
            {b.title}
          </Typography>
          {b.own && (
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
              Собственные разборы без книги-первоисточника: числа в главах — допущения.
            </Typography>
          )}
          <Grid container spacing={2} sx={{ mt: b.own ? 0 : 1.5 }}>
            {SD_CHAPTERS.filter((ch) => ch.book === b.id).map((ch) => (
              <Grid key={ch.dir} size={{ xs: 12, md: 6, xl: 4 }}>
                <ChapterCard ch={ch} />
              </Grid>
            ))}
          </Grid>
        </Box>
      ))}
    </Stack>
  </Container>
);
