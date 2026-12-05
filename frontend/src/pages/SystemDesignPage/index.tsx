import { useMemo } from 'react';
import { Box, Button, Container, Grid, Stack, Typography } from '@mui/material';
import { SearchOff } from '@mui/icons-material';
import { useSearchParams } from 'react-router-dom';
import { EmptyState } from '../../components/ui';
import { useSdProgressList } from '../../queries/sdLab';
import { useTokens, wideFrame } from '../../theme/tokens';
import { plural } from '../../utils/difficulty';
import { CatalogHero } from './CatalogHero';
import { CatalogToolbar } from './CatalogToolbar';
import { ChapterCard } from './ChapterCard';
import { SD_BOOKS, SD_CHAPTERS } from './chapters';
import type { SdChapter } from './chapters';
import {
  EMPTY_FILTERS,
  continueChapter,
  filterChapters,
  filtersFromParams,
  filtersToParams,
  techCounts,
} from './catalog';
import type { SdChapterProgress, SdFilters } from './catalog';
import { TrackCards } from './TrackCards';
import { TRACKS } from './tracks';

const DIRS = SD_CHAPTERS.map((ch) => ch.dir);
const TECHS = techCounts(SD_CHAPTERS);

interface GridProps {
  list: SdChapter[];
  progress: Map<string, SdChapterProgress>;
  filters: SdFilters;
  onTech: (tech: string) => void;
  showTrack?: boolean;
}

const ChapterGrid = ({ list, progress, filters, onTech, showTrack }: GridProps) => (
  <Grid container spacing={2}>
    {list.map((ch) => (
      <Grid key={ch.dir} size={{ xs: 12, md: 6, xl: 4 }}>
        <ChapterCard
          ch={ch}
          progress={progress.get(ch.dir)}
          query={filters.q}
          activeTech={filters.tech}
          onTech={onTech}
          showTrack={showTrack}
        />
      </Grid>
    ))}
  </Grid>
);

export const SystemDesignPage = () => {
  const { c, mode } = useTokens();
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => filtersFromParams(params), [params]);
  const { progress } = useSdProgressList(DIRS);

  const set = (patch: Partial<SdFilters>) =>
    setParams(filtersToParams({ ...filters, ...patch }), { replace: true });
  const reset = () => setParams(filtersToParams(EMPTY_FILTERS), { replace: true });
  const onTech = (tech: string) => set({ tech });

  const list = useMemo(() => filterChapters(SD_CHAPTERS, filters, progress), [filters, progress]);
  const resume = useMemo(() => continueChapter(SD_CHAPTERS, progress), [progress]);
  // По направлениям — группами с подписью; при другой сортировке один список, направление видно на карточке.
  const groups =
    filters.sort === 'book'
      ? SD_BOOKS.map((b) => ({ b, items: list.filter((ch) => ch.book === b.id) })).filter(
          (g) => g.items.length,
        )
      : [];

  return (
    <Container maxWidth={false} sx={{ ...wideFrame, pb: { xs: 6, md: 10 } }}>
      <CatalogHero progress={progress} resume={resume} techCount={TECHS.length} />

      <Box component="section" aria-labelledby="sd-tracks" sx={{ mb: { xs: 4, md: 5 } }}>
        <Typography id="sd-tracks" variant="h6" component="h2" sx={{ mb: 1.5 }}>
          Направления
        </Typography>
        <TrackCards
          active={filters.track}
          onSelect={(track) => set({ track })}
          progress={progress}
        />
      </Box>

      <Box
        component="section"
        id="sd-catalog"
        aria-labelledby="sd-all"
        sx={{ scrollMarginTop: 80 }}
      >
        <Typography id="sd-all" variant="h6" component="h2" sx={{ mb: 1.5 }}>
          {filters.track ? (TRACKS[filters.track]?.short ?? 'Системы') : 'Все системы'}
        </Typography>
        <CatalogToolbar
          filters={filters}
          onChange={set}
          onReset={reset}
          techs={TECHS}
          resultCount={list.length}
        />

        <Box sx={{ mt: 3 }}>
          {!list.length ? (
            <EmptyState
              icon={<SearchOff />}
              title="Ничего не нашлось"
              description="Попробуй другое слово или сними часть фильтров."
              action={
                <Button variant="outlined" onClick={reset}>
                  Сбросить фильтры
                </Button>
              }
            />
          ) : groups.length ? (
            <Stack spacing={4}>
              {groups.map(({ b, items }) => {
                const tone = TRACKS[b.id].tone(c, mode === 'dark');
                return (
                  <Box key={b.id} component="section" aria-label={b.title}>
                    <Stack
                      direction="row"
                      alignItems="baseline"
                      useFlexGap
                      flexWrap="wrap"
                      columnGap={1.25}
                      sx={{ mb: 1.5 }}
                    >
                      <Box
                        aria-hidden
                        sx={{
                          width: 10,
                          height: 10,
                          borderRadius: '3px',
                          backgroundColor: tone,
                          alignSelf: 'center',
                        }}
                      />
                      <Typography component="h3" sx={{ fontWeight: 650 }}>
                        {b.title}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {items.length} {plural(items.length, ['система', 'системы', 'систем'])}
                        {b.own
                          ? ' · собственные разборы, числа — допущения'
                          : ' · цифры как в книге'}
                      </Typography>
                    </Stack>
                    <ChapterGrid
                      list={items}
                      progress={progress}
                      filters={filters}
                      onTech={onTech}
                    />
                  </Box>
                );
              })}
            </Stack>
          ) : (
            <ChapterGrid
              list={list}
              progress={progress}
              filters={filters}
              onTech={onTech}
              showTrack
            />
          )}
        </Box>
      </Box>
    </Container>
  );
};
