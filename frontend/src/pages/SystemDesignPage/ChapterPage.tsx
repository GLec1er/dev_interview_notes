import { useEffect, useRef, useState } from 'react';
import { Box, CircularProgress, IconButton, Stack, Tooltip, Typography } from '@mui/material';
import { ArrowBack, ChevronLeft, ChevronRight } from '@mui/icons-material';
import { Link as RouterLink, useParams } from 'react-router-dom';
import { useTheme } from '../../context/theme-context';
import { useSdProgress } from '../../queries/sdLab';
import { layout, useTokens } from '../../theme/tokens';
import { NotFoundPage } from '../NotFoundPage';
import { SD_CHAPTERS, findChapter } from './chapters';
import type { SdChapter } from './chapters';

/** InterviewBox пока только на русском; глава умеет и `en` (машинный перевод), если язык появится. */
const LANG = 'ru';
/** Высота полосы над главой: назад, название, соседние главы. */
const BAR = 48;

const ChapterFrame = ({ ch }: { ch: SdChapter }) => {
  const { mode } = useTheme();
  const { c } = useTokens();
  const { ready, onSave, synced } = useSdProgress(ch.dir);
  const frame = useRef<HTMLIFrameElement>(null);
  // Тема при загрузке идёт параметром (без мигания), дальнейшие смены — сообщением: iframe не перезагружается.
  const [src] = useState(() => `/sd-lab/${ch.dir}/index.html?embed=1&theme=${mode}&lang=${LANG}`);

  const post = (msg: object) =>
    frame.current?.contentWindow?.postMessage(msg, window.location.origin);
  const modeRef = useRef(mode);
  useEffect(() => {
    modeRef.current = mode;
    frame.current?.contentWindow?.postMessage(
      { type: 'sd-lab:theme', theme: mode },
      window.location.origin,
    );
  }, [mode]);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow) return;
      const m = e.data as { type?: string; chapter?: string; state?: unknown };
      if (
        m?.type === 'sd-lab:save' &&
        m.chapter === ch.dir &&
        m.state &&
        typeof m.state === 'object'
      ) {
        onSave(m.state as Record<string, unknown>);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [ch.dir, onSave]);

  const i = SD_CHAPTERS.indexOf(ch);
  const prev = SD_CHAPTERS[i - 1];
  const next = SD_CHAPTERS[i + 1];

  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        height: `calc(100dvh - ${layout.headerHeight}px)`,
        minHeight: 480,
      }}
    >
      <Stack
        direction="row"
        alignItems="center"
        spacing={1}
        sx={{
          height: BAR,
          flex: '0 0 auto',
          px: { xs: 1, sm: 2 },
          borderBottom: `1px solid ${c.border}`,
        }}
      >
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
          component="h1"
          noWrap
          sx={{ fontWeight: 650, fontSize: '0.95rem', minWidth: 0 }}
        >
          Глава {ch.n}. {ch.title}
        </Typography>
        <Typography
          variant="caption"
          color="text.secondary"
          noWrap
          sx={{ display: { xs: 'none', md: 'block' }, flex: 1 }}
        >
          {synced
            ? 'Прогресс сохраняется в аккаунте'
            : 'Прогресс хранится в этом браузере — войдите, чтобы сохранять его в аккаунте'}
        </Typography>
        <Box sx={{ flex: { xs: 1, md: 0 } }} />
        <Tooltip title={prev ? prev.title : ''}>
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
        <Tooltip title={next ? next.title : ''}>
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
      {ready ? (
        <Box
          component="iframe"
          ref={frame}
          src={src}
          title={`Глава ${ch.n}. ${ch.title}`}
          allow="clipboard-write"
          onLoad={() => post({ type: 'sd-lab:theme', theme: modeRef.current })}
          sx={{ flex: 1, width: '100%', border: 0, display: 'block', backgroundColor: c.bg }}
        />
      ) : (
        <Box sx={{ flex: 1, display: 'grid', placeItems: 'center' }}>
          <CircularProgress size={28} aria-label="Загружаем прогресс главы" />
        </Box>
      )}
    </Box>
  );
};

export const SystemDesignChapterPage = () => {
  const ch = findChapter(useParams().chapter);
  if (!ch) return <NotFoundPage />;
  // key: при переходе на соседнюю главу состояние и iframe создаются заново
  return <ChapterFrame key={ch.dir} ch={ch} />;
};
