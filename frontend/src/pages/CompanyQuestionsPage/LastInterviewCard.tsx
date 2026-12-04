import { Box, Button, LinearProgress, Stack, Typography } from '@mui/material';
import {
  AssessmentOutlined as ResultsIcon,
  PlayArrowRounded as PlayIcon,
  HistoryRounded as HistoryIcon,
} from '@mui/icons-material';
import { radius, useTokens } from '../../theme/tokens';
import { plural } from '../../utils/difficulty';
import type { LastInterview } from './companyView';

const dateFormat = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit',
});
const Q: [string, string, string] = ['вопрос', 'вопроса', 'вопросов'];

interface LastInterviewCardProps {
  last: LastInterview;
  onResume: () => void;
  onResults: () => void;
}

/** Последнее собеседование по компании из localStorage: продолжить незавершённое или открыть итоги. */
export const LastInterviewCard = ({ last, onResume, onResults }: LastInterviewCardProps) => {
  const { c } = useTokens();
  const unfinished = !last.finished;
  const when = dateFormat.format(new Date(last.finishedAt ?? last.startedAt));
  const stats = [
    last.average !== null && `средний балл ${last.average.toFixed(1).replace('.', ',')}`,
    last.strong > 0 && `сильных ${last.strong}`,
    last.weak > 0 && `слабых ${last.weak}`,
  ].filter(Boolean);

  return (
    <Box
      component="section"
      aria-label={unfinished ? 'Незавершённое собеседование' : 'Последнее собеседование'}
      sx={{
        mb: 3,
        p: { xs: 1.5, sm: 2 },
        border: `1px solid ${unfinished ? c.accentBorder : c.border}`,
        borderRadius: `${radius.lg}px`,
        bgcolor: unfinished ? c.accentSoft : c.panel,
        display: 'flex',
        flexDirection: { xs: 'column', sm: 'row' },
        alignItems: { sm: 'center' },
        gap: { xs: 1.5, sm: 2 },
      }}
    >
      <Stack direction="row" spacing={1.5} alignItems="center" sx={{ flex: 1, minWidth: 0 }}>
        <Box
          sx={{
            width: 36,
            height: 36,
            flexShrink: 0,
            display: 'grid',
            placeItems: 'center',
            borderRadius: `${radius.md}px`,
            bgcolor: c.surface,
            color: c.accent,
          }}
        >
          <HistoryIcon fontSize="small" />
        </Box>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography variant="body2" sx={{ fontWeight: 650 }}>
            {unfinished ? 'Незавершённое собеседование' : 'Последнее собеседование'}
            <Box component="span" sx={{ color: c.textMuted, fontWeight: 400 }}>
              {' '}
              · {unfinished ? 'начато' : 'завершено'} {when}
            </Box>
          </Typography>
          {unfinished ? (
            <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mt: 0.5 }}>
              <LinearProgress
                variant="determinate"
                value={(last.answered / last.total) * 100}
                aria-label={`Отвечено ${last.answered} из ${last.total}`}
                sx={{
                  flex: 1,
                  maxWidth: 220,
                  height: 4,
                  borderRadius: 2,
                  bgcolor: c.track,
                  '& .MuiLinearProgress-bar': { backgroundColor: c.accent },
                }}
              />
              <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>
                отвечено {last.answered} из {last.total}
              </Typography>
            </Stack>
          ) : (
            <Typography variant="caption" color="text.secondary">
              {last.total} {plural(last.total, Q)}
              {stats.length > 0 && ` · ${stats.join(' · ')}`}
            </Typography>
          )}
        </Box>
      </Stack>
      <Stack direction="row" spacing={1} sx={{ flexShrink: 0 }}>
        {unfinished && (
          <Button
            variant="contained"
            size="small"
            startIcon={<PlayIcon />}
            onClick={onResume}
            sx={{
              flex: { xs: 1, sm: 'none' },
              bgcolor: c.accent,
              color: c.onAccent,
              '&:hover': { bgcolor: c.accentHover },
            }}
          >
            Продолжить
          </Button>
        )}
        {last.answered > 0 && (
          <Button
            variant="outlined"
            size="small"
            startIcon={<ResultsIcon />}
            onClick={onResults}
            sx={{ flex: { xs: 1, sm: 'none' } }}
          >
            Итоги
          </Button>
        )}
      </Stack>
    </Box>
  );
};
