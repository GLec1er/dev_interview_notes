import { Box, Grid, Stack, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import { radius, useTokens } from '../../theme/tokens';
import { plural } from '../../utils/difficulty';
import { SD_BOOKS, SD_CHAPTERS } from './chapters';
import type { SdChapterProgress } from './catalog';
import { TRACKS } from './tracks';

interface TrackCardsProps {
  active: string;
  onSelect: (track: string) => void;
  progress: Map<string, SdChapterProgress>;
}

/** Направления каталога: что внутри и для кого. Клик оставляет в списке только это направление. */
export const TrackCards = ({ active, onSelect, progress }: TrackCardsProps) => {
  const { c, mode } = useTokens();
  return (
    <Grid container spacing={1.5} component="nav" aria-label="Направления">
      {SD_BOOKS.map((b) => {
        const meta = TRACKS[b.id];
        const tone = meta.tone(c, mode === 'dark');
        const Icon = meta.icon;
        const list = SD_CHAPTERS.filter((ch) => ch.book === b.id);
        const started = list.filter((ch) => progress.has(ch.dir)).length;
        const on = active === b.id;
        return (
          <Grid key={b.id} size={{ xs: 12, sm: 6, lg: 3 }}>
            <Box
              component="button"
              type="button"
              aria-pressed={on}
              onClick={() => onSelect(on ? '' : b.id)}
              sx={{
                display: 'flex',
                flexDirection: 'column',
                gap: 1,
                width: '100%',
                height: '100%',
                p: 2,
                textAlign: 'left',
                font: 'inherit',
                color: 'inherit',
                cursor: 'pointer',
                borderRadius: `${radius.lg}px`,
                border: `1px solid ${on ? tone : c.border}`,
                backgroundColor: on ? alpha(tone, 0.08) : c.surface,
                boxShadow: on ? `inset 0 0 0 1px ${tone}` : 'none',
                transition: 'border-color .15s ease, background-color .15s ease',
                '&:hover': { borderColor: alpha(tone, 0.6) },
                '&:focus-visible': { outline: `2px solid ${tone}`, outlineOffset: 2 },
              }}
            >
              <Stack direction="row" alignItems="center" spacing={1.25}>
                <Box
                  sx={{
                    display: 'grid',
                    placeItems: 'center',
                    width: 34,
                    height: 34,
                    borderRadius: `${radius.md}px`,
                    color: tone,
                    backgroundColor: alpha(tone, 0.14),
                  }}
                >
                  <Icon sx={{ fontSize: 19 }} />
                </Box>
                <Box sx={{ minWidth: 0 }}>
                  <Typography sx={{ fontWeight: 650, lineHeight: 1.25 }}>{meta.short}</Typography>
                  <Typography variant="caption" color="text.secondary">
                    {list.length} {plural(list.length, ['система', 'системы', 'систем'])}
                    {started > 0 && (
                      <Box component="span" sx={{ color: tone }}>
                        {` · начато ${started}`}
                      </Box>
                    )}
                  </Typography>
                </Box>
              </Stack>
              <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.8125rem' }}>
                {meta.about}
              </Typography>
            </Box>
          </Grid>
        );
      })}
    </Grid>
  );
};
