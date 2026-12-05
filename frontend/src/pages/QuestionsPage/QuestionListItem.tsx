import { Box, IconButton, Stack, Tooltip, Typography } from '@mui/material';
import { EventRepeatRounded, StickyNote2Outlined, Star, StarBorder } from '@mui/icons-material';
import { Link as RouterLink } from 'react-router-dom';
import { useProgress, useSetMastery, useToggleFavorite } from '../../queries/progress';
import { useNotes } from '../../queries/study';
import { MasteryIconButton } from '../../components/ui/Mastery';
import { useMasteryColor } from '../../components/ui/masteryLevels';
import type { Question } from '../../types';
import { useTokens } from '../../theme/tokens';
import { getDifficultyColors, getDifficultyLabel } from '../../utils/difficulty';

const VISIBLE_COMPANIES = 3;

interface QuestionListItemProps {
  question: Question;
  /** null — не показывать раздел (например, когда список уже отфильтрован по разделу). */
  categoryName: string | null;
  currentUserId?: string;
}

export const QuestionListItem = ({ question, categoryName, currentUserId }: QuestionListItemProps) => {
  const { c, mode } = useTokens();
  const masteryColor = useMasteryColor();
  const difficultyColors = getDifficultyColors(question.difficulty, mode);
  const { levelOf, favorites, due, isSuccess } = useProgress();
  const setMastery = useSetMastery();
  const toggleFavorite = useToggleFavorite();
  const level = isSuccess ? levelOf(question.id) : null;
  const isFavorite = favorites.has(question.id);
  const isDue = isSuccess && due.has(question.id);
  const note = useNotes().byId.get(question.id);

  const isOwnQuestion = Boolean(question.user_id) && question.user_id === currentUserId;
  const companies = (question.companies ?? []).map((company) => company.name);
  const shown = companies.slice(0, VISIBLE_COMPANIES);
  const hidden = companies.slice(VISIBLE_COMPANIES);

  return (
    <Box
      sx={{
        position: 'relative',
        display: 'grid',
        gridTemplateColumns: { xs: 'minmax(0,1fr) auto', md: 'minmax(0,1fr) 104px auto' },
        gridTemplateAreas: { xs: '"main actions" "meta actions"', md: '"main difficulty actions" "meta difficulty actions"' },
        alignItems: 'center',
        columnGap: 1.5,
        rowGap: 0.5,
        minWidth: 0,
        px: { xs: 1.5, sm: 2 },
        py: 1.25,
        borderBottom: `1px solid ${c.border}`,
        // полоска слева — степень знания
        boxShadow: level ? `inset 3px 0 0 ${masteryColor(level).fg}` : 'none',
        transition: 'background-color .12s',
        '&:last-of-type': { borderBottom: 0 },
        '&:hover': { bgcolor: c.surfaceHover },
        '&:hover .q-title': { color: c.accent },
        '&:focus-within': { bgcolor: c.surfaceHover },
      }}
    >
      <Box sx={{ gridArea: 'main', minWidth: 0 }}>
        <Typography
          className="q-title"
          component={RouterLink}
          to={`/questions/${question.slug}`}
          sx={{
            color: c.text,
            fontSize: '.9375rem',
            fontWeight: 600,
            lineHeight: 1.4,
            textDecoration: 'none',
            overflowWrap: 'anywhere',
            transition: 'color .12s',
            // вся строка кликабельна: ссылка растянута на строку, кнопки лежат поверх
            '&::after': { content: '""', position: 'absolute', inset: 0 },
            '&:focus-visible': { outline: 'none' },
            '&:focus-visible::after': { outline: `2px solid ${c.accent}`, outlineOffset: -2, borderRadius: '4px' },
          }}
        >
          {question.title}
        </Typography>
      </Box>

      <Stack
        direction="row"
        alignItems="center"
        flexWrap="wrap"
        columnGap={1}
        rowGap={0.5}
        sx={{ gridArea: 'meta', minWidth: 0, fontSize: '.75rem', color: c.textMuted }}
      >
        <Box component="span" sx={{ display: { xs: 'inline-flex', md: 'none' }, alignItems: 'center', gap: 0.6, color: difficultyColors.fg, fontWeight: 600 }}>
          <Box component="span" sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: 'currentColor' }} />
          {getDifficultyLabel(question.difficulty)}
        </Box>
        {isDue && (
          <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.4, color: c.accent, fontWeight: 600 }}>
            <EventRepeatRounded sx={{ fontSize: 13 }} />
            Пора повторить
          </Box>
        )}
        {note && (
          <Tooltip title={<Box sx={{ whiteSpace: 'pre-wrap' }}>{note.length > 280 ? `${note.slice(0, 280)}…` : note}</Box>}>
            <Box
              component="span"
              tabIndex={0}
              aria-label={`Моя заметка: ${note}`}
              sx={{ position: 'relative', zIndex: 1, display: 'inline-flex', alignItems: 'center', gap: 0.4, color: c.textMuted, cursor: 'default', borderRadius: '4px', '&:focus-visible': { outline: `2px solid ${c.accent}` } }}
            >
              <StickyNote2Outlined sx={{ fontSize: 13 }} />
              Заметка
            </Box>
          </Tooltip>
        )}
        {categoryName && <span>{categoryName}</span>}
        {isOwnQuestion && <span>Мой вопрос</span>}
        {shown.length > 0 && (
          <Stack direction="row" alignItems="center" gap={0.5} flexWrap="wrap" sx={{ minWidth: 0 }}>
            {shown.map((name) => (
              <Box key={name} component="span" sx={{ px: 0.75, py: 0.1, borderRadius: '5px', border: `1px solid ${c.border}`, bgcolor: c.surface2, color: c.textMuted, whiteSpace: 'nowrap' }}>
                {name}
              </Box>
            ))}
            {hidden.length > 0 && (
              <Tooltip title={hidden.join(', ')}>
                <Box component="span" tabIndex={0} sx={{ position: 'relative', zIndex: 1, px: 0.6, color: c.textSubtle, cursor: 'default', borderRadius: '4px', '&:focus-visible': { outline: `2px solid ${c.accent}` } }}>
                  +{hidden.length}
                </Box>
              </Tooltip>
            )}
          </Stack>
        )}
      </Stack>

      <Box
        sx={{
          gridArea: 'difficulty',
          display: { xs: 'none', md: 'inline-flex' },
          justifySelf: 'start',
          alignItems: 'center',
          gap: 0.75,
          px: 1,
          py: 0.35,
          borderRadius: 99,
          fontSize: '.75rem',
          fontWeight: 600,
          color: difficultyColors.fg,
          bgcolor: difficultyColors.bg,
        }}
      >
        <Box component="span" sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: 'currentColor' }} />
        {getDifficultyLabel(question.difficulty)}
      </Box>

      <Stack direction="row" alignItems="center" sx={{ gridArea: 'actions', position: 'relative', zIndex: 1 }}>
        <Tooltip title={isFavorite ? 'Убрать из избранного' : 'В избранное'}>
          <span>
            <IconButton
              aria-label={isFavorite ? 'Убрать из избранного' : 'Добавить в избранное'}
              aria-pressed={isFavorite}
              disabled={!isSuccess}
              onClick={() => toggleFavorite.mutate({ id: question.id, on: !isFavorite })}
              sx={{ width: 36, height: 36, color: isFavorite ? c.accent : c.textSubtle, '&:hover': { color: c.accent } }}
            >
              {isFavorite ? <Star sx={{ fontSize: 19 }} /> : <StarBorder sx={{ fontSize: 19 }} />}
            </IconButton>
          </span>
        </Tooltip>
        <MasteryIconButton
          level={level}
          due={isDue}
          disabled={!isSuccess}
          onSelect={(next) => setMastery.mutate({ id: question.id, level: next }, { onError: (err) => console.error('Failed to set mastery:', err) })}
        />
      </Stack>
    </Box>
  );
};
