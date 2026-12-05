import { useEffect, useState } from 'react';
import { Box, CircularProgress, IconButton, Stack, Tooltip, Typography } from '@mui/material';
import { ArrowBack, ChevronLeft, ChevronRight, CloudDone, CloudOff } from '@mui/icons-material';
import { Link as RouterLink, useParams } from 'react-router-dom';
import { useSdProgress } from '../../queries/sdLab';
import { loadChapter } from '../../sdLab/chapters';
import { LabPage } from '../../sdLab/ui/LabPage';
import type { UiLab } from '../../sdLab/ui/labTypes';
import { useTokens } from '../../theme/tokens';
import { NotFoundPage } from '../NotFoundPage';
import { SD_BOOKS, SD_CHAPTERS, findChapter } from './chapters';
import type { SdChapter } from './chapters';

/** Полоса над главой: назад к списку, название, где хранится прогресс, соседние главы. */
const ChapterBar = ({ ch, synced }: { ch: SdChapter; synced: boolean }) => {
  const { c } = useTokens();
  const i = SD_CHAPTERS.indexOf(ch);
  const prev = SD_CHAPTERS[i - 1];
  const next = SD_CHAPTERS[i + 1];
  return (
    <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 2, minHeight: 40 }}>
      <Tooltip title="Все системы">
        <IconButton
          component={RouterLink}
          to="/system-design"
          size="small"
          aria-label="Все системы"
        >
          <ArrowBack fontSize="small" />
        </IconButton>
      </Tooltip>
      <Typography
        noWrap
        sx={{ fontWeight: 600, fontSize: '0.9rem', minWidth: 0, color: c.textMuted }}
      >
        System Design · глава {ch.n}
      </Typography>
      <Tooltip
        title={
          synced
            ? 'Прогресс сохраняется в аккаунте'
            : 'Прогресс хранится в этом браузере — войдите, чтобы сохранять его в аккаунте'
        }
      >
        <Stack
          direction="row"
          spacing={0.5}
          alignItems="center"
          sx={{ color: c.textSubtle, fontSize: '0.78rem', flex: 1, minWidth: 0 }}
        >
          {synced ? <CloudDone sx={{ fontSize: 16 }} /> : <CloudOff sx={{ fontSize: 16 }} />}
          <Box
            component="span"
            sx={{
              display: { xs: 'none', md: 'inline' },
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {synced
              ? 'Прогресс сохраняется в аккаунте'
              : 'Прогресс хранится в этом браузере — войдите, чтобы сохранять его в аккаунте'}
          </Box>
        </Stack>
      </Tooltip>
      <Tooltip title={prev ? `Глава ${prev.n}. ${prev.title}` : ''}>
        <span>
          <IconButton
            component={RouterLink}
            to={prev ? `/system-design/${prev.dir}` : '#'}
            size="small"
            disabled={!prev}
            aria-label="Предыдущая глава"
          >
            <ChevronLeft fontSize="small" />
          </IconButton>
        </span>
      </Tooltip>
      <Tooltip title={next ? `Глава ${next.n}. ${next.title}` : ''}>
        <span>
          <IconButton
            component={RouterLink}
            to={next ? `/system-design/${next.dir}` : '#'}
            size="small"
            disabled={!next}
            aria-label="Следующая глава"
          >
            <ChevronRight fontSize="small" />
          </IconButton>
        </span>
      </Tooltip>
    </Stack>
  );
};

const Chapter = ({ ch }: { ch: SdChapter }) => {
  const { ready, onSave, synced } = useSdProgress(ch.dir);
  const [lab, setLab] = useState<UiLab | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let alive = true;
    loadChapter(ch.n).then(
      (L) => alive && setLab(L as UiLab),
      () => alive && setError(true),
    );
    return () => {
      alive = false;
    };
  }, [ch.n]);
  useEffect(() => {
    document.title = `${ch.title} · System Design · InterviewBox`;
  }, [ch.title]);
  const book = SD_BOOKS.find((b) => b.id === ch.book) || { title: 'System Design' };

  return (
    // main — flex-колонка, а mx: auto отключает растяжение: без width: 100% ширина считалась бы по содержимому
    // (степпер, карта) и страница уезжала бы вбок
    <Box
      sx={{
        width: '100%',
        minWidth: 0,
        maxWidth: 1680,
        mx: 'auto',
        px: { xs: 2, md: 3 },
        py: { xs: 2, md: 3 },
      }}
    >
      <ChapterBar ch={ch} synced={synced} />
      {error ? (
        <Typography color="error">Не удалось загрузить главу. Обновите страницу.</Typography>
      ) : ready && lab ? (
        // Состояние читается из localStorage при монтировании: useSdProgress уже положил туда серверное.
        <LabPage L={lab} book={book} onSave={onSave} />
      ) : (
        <Box sx={{ display: 'grid', placeItems: 'center', minHeight: 360 }}>
          <CircularProgress size={28} aria-label="Загружаем главу" />
        </Box>
      )}
    </Box>
  );
};

export const SystemDesignChapterPage = () => {
  const ch = findChapter(useParams().chapter);
  if (!ch) return <NotFoundPage />;
  // key: при переходе на соседнюю главу состояние создаётся заново
  return <Chapter key={ch.dir} ch={ch} />;
};
