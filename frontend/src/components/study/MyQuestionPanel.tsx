import { Box, Stack, Typography } from '@mui/material';
import { radius, useTokens } from '../../theme/tokens';
import { AttemptHistory } from './AttemptHistory';
import { NoteEditor } from './NoteEditor';

/** Блок «Моё» на странице вопроса: личная заметка и история оценок. ``spaced`` — над ним нет блока оценки. */
export const MyQuestionPanel = ({ questionId, spaced = false }: { questionId: string; spaced?: boolean }) => {
  const { c } = useTokens();
  return (
    <Box
      component="section"
      aria-label="Моё"
      sx={{ mt: spaced ? { xs: 5, md: 6 } : 2, p: { xs: 2, md: 2.5 }, border: `1px solid ${c.border}`, borderRadius: `${radius.xl}px`, bgcolor: c.surface }}
    >
      <Typography sx={{ mb: 1.25, fontSize: '0.75rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: c.textSubtle }}>
        Моё
      </Typography>
      <Stack spacing={2}>
        <NoteEditor questionId={questionId} />
        <AttemptHistory questionId={questionId} />
      </Stack>
    </Box>
  );
};
