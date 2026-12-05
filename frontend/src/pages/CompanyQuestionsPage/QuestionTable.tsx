import { Box, IconButton, Stack, Tooltip, Typography } from '@mui/material';
import { Star, StarBorder } from '@mui/icons-material';
import { Link as RouterLink } from 'react-router-dom';
import { MasteryIconButton } from '../../components/ui/Mastery';
import { ScoreBadge } from '../../components/interview/ScoreBadge';
import { useTokens } from '../../theme/tokens';
import { getDifficultyColors, getDifficultyLabel } from '../../utils/difficulty';
import type { MasteryLevel, Question } from '../../types';

/** Колонки: вопрос | сложность | балл ИИ | избранное | статус. */
const COLUMNS = 'minmax(0,1fr) 104px 56px 40px 52px';

export const QuestionTableHead = () => {
  const { c } = useTokens();
  return (
    <Box
      aria-hidden
      sx={{
        display: { xs: 'none', sm: 'grid' },
        gridTemplateColumns: COLUMNS,
        gap: 1.5,
        px: 2,
        py: 1,
        fontSize: '.75rem',
        color: c.textMuted,
        bgcolor: c.panelHead,
        borderBlock: `1px solid ${c.border}`,
      }}
    >
      <span>Вопрос</span>
      <span>Сложность</span>
      <Tooltip title="Оценка ИИ в последнем собеседовании" placement="top">
        <span>Балл</span>
      </Tooltip>
      <span />
      <Box component="span" sx={{ textAlign: 'center' }}>
        Статус
      </Box>
    </Box>
  );
};

interface QuestionRowProps {
  question: Question;
  showCategory: boolean;
  level: MasteryLevel | null;
  /** Пора повторить: та же оценка засчитывается как повторение. */
  due?: boolean;
  score: number | undefined;
  favorite: boolean;
  statusDisabled: boolean;
  onLevel: (level: MasteryLevel | null) => void;
  onFavorite: () => void;
}

export const QuestionRow = ({
  question,
  showCategory,
  level,
  due = false,
  score,
  favorite,
  statusDisabled,
  onLevel,
  onFavorite,
}: QuestionRowProps) => {
  const { c, mode } = useTokens();
  const color = getDifficultyColors(question.difficulty, mode).fg;
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: { xs: 'minmax(0,1fr) auto 40px 44px', sm: COLUMNS },
        gridTemplateAreas: {
          xs: '"title title fav status" "difficulty score fav status"',
          sm: '"title difficulty score fav status"',
        },
        alignItems: 'center',
        columnGap: { xs: 1, sm: 1.5 },
        rowGap: 0.5,
        px: 2,
        py: { xs: 1, sm: 0.25 },
        minHeight: { xs: 64, sm: 48 },
        borderBottom: `1px solid ${c.border}`,
        '&:last-of-type': { borderBottom: 0 },
        '&:hover': { bgcolor: c.surfaceHover },
      }}
    >
      <Box sx={{ gridArea: 'title', minWidth: 0 }}>
        <Typography
          component={RouterLink}
          to={`/questions/${question.id}`}
          sx={{
            color: c.text,
            fontSize: '.875rem',
            fontWeight: 650,
            textDecoration: 'none',
            overflowWrap: 'anywhere',
            '&:hover': { color: c.accent, textDecoration: 'underline' },
            '&:focus-visible': { outline: `2px solid ${c.accent}`, outlineOffset: 3 },
          }}
        >
          {question.title}
        </Typography>
        {showCategory && question.category?.name && (
          <Typography variant="caption" sx={{ display: 'block', color: c.textMuted }}>
            {question.category.name}
          </Typography>
        )}
      </Box>
      <Stack
        direction="row"
        spacing={0.75}
        alignItems="center"
        sx={{ gridArea: 'difficulty', color }}
      >
        <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: 'currentColor' }} />
        <Typography variant="caption">{getDifficultyLabel(question.difficulty)}</Typography>
      </Stack>
      <Box sx={{ gridArea: 'score', justifySelf: { xs: 'end', sm: 'start' } }}>
        {score !== undefined ? (
          <ScoreBadge score={score} size="sm" />
        ) : (
          <Typography
            variant="caption"
            sx={{ color: c.textSubtle, display: { xs: 'none', sm: 'inline' } }}
          >
            —
          </Typography>
        )}
      </Box>
      <Box sx={{ gridArea: 'fav', justifySelf: 'center' }}>
        <Tooltip title={favorite ? 'Убрать из избранного' : 'В избранное'}>
          <IconButton
            aria-label={
              favorite
                ? `Убрать «${question.title}» из избранного`
                : `Добавить «${question.title}» в избранное`
            }
            aria-pressed={favorite}
            onClick={onFavorite}
            sx={{
              width: 36,
              height: 36,
              color: favorite ? c.accent : c.textSubtle,
              '&:hover': { color: c.accent },
            }}
          >
            {favorite ? <Star sx={{ fontSize: 19 }} /> : <StarBorder sx={{ fontSize: 19 }} />}
          </IconButton>
        </Tooltip>
      </Box>
      <Box sx={{ gridArea: 'status', justifySelf: 'center' }}>
        <MasteryIconButton size={36} level={level} due={due} disabled={statusDisabled} onSelect={onLevel} />
      </Box>
    </Box>
  );
};
