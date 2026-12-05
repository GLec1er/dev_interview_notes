import { Box, Button, IconButton, Stack, Tooltip, alpha } from '@mui/material';
import {
  ArrowForward as ArrowForwardIcon,
  Bookmark as BookmarkIcon,
  BookmarkBorder as BookmarkBorderIcon,
  LinkRounded as LinkIcon,
} from '@mui/icons-material';
import { MasteryButton } from '../../components/ui/Mastery';
import { useTokens } from '../../theme/tokens';
import type { MasteryLevel } from '../../types';

export interface QuestionActionsProps {
  level: MasteryLevel | null;
  /** Пора повторить: та же оценка засчитывается как повторение. */
  due: boolean;
  completionLoading: boolean;
  onSetLevel: (level: MasteryLevel | null) => void;
  isBookmarked: boolean;
  onToggleBookmark: () => void;
  onShare: () => void;
  hasNext: boolean;
  onNext: () => void;
  onAll: () => void;
}

const useActionStyles = () => {
  const { c } = useTokens();
  return { c, squareSx: { width: 40, height: 40, flexShrink: 0, border: `1px solid ${c.border}` } };
};

export const DesktopActions = ({
  level,
  due,
  completionLoading,
  onSetLevel,
  isBookmarked,
  onToggleBookmark,
  onShare,
  hasNext,
  onNext,
}: QuestionActionsProps) => {
  const { c, squareSx } = useActionStyles();

  return (
    <Stack direction="row" spacing={1} alignItems="center" sx={{ display: { xs: 'none', md: 'flex', lg: 'none' }, mt: 3 }}>
      <MasteryButton level={level} due={due} onSelect={onSetLevel} disabled={completionLoading} loading={completionLoading} />
      <Button
        variant="outlined"
        onClick={onToggleBookmark}
        startIcon={isBookmarked ? <BookmarkIcon sx={{ color: c.warning }} /> : <BookmarkBorderIcon />}
      >
        {isBookmarked ? 'В избранном' : 'В избранное'}
      </Button>
      <Tooltip title="Скопировать ссылку">
        <IconButton aria-label="Скопировать ссылку на вопрос" onClick={onShare} sx={squareSx}>
          <LinkIcon fontSize="small" />
        </IconButton>
      </Tooltip>
      <Box sx={{ flex: 1 }} />
      {hasNext && (
        <Button variant="contained" endIcon={<ArrowForwardIcon />} onClick={onNext}>
          Следующий вопрос
        </Button>
      )}
    </Stack>
  );
};

/** Липкая панель внизу колонки: остаётся у нижнего края экрана, а в конце страницы встаёт перед футером. */
export const MobileActionBar = ({
  level,
  due,
  completionLoading,
  onSetLevel,
  isBookmarked,
  onToggleBookmark,
  onShare,
  hasNext,
  onNext,
  onAll,
}: QuestionActionsProps) => {
  const { c, squareSx } = useActionStyles();

  return (
    <Box
      sx={{
        display: { xs: 'flex', md: 'none' },
        alignItems: 'center',
        gap: 1,
        position: 'sticky',
        bottom: 0,
        zIndex: 10,
        mt: 4,
        mx: { xs: -2, sm: -3 },
        px: { xs: 2, sm: 3 },
        pt: 1.25,
        pb: 'calc(10px + env(safe-area-inset-bottom))',
        backgroundColor: alpha(c.bg, 0.9),
        backdropFilter: 'blur(12px)',
        borderTop: `1px solid ${c.border}`,
      }}
    >
      <MasteryButton
        level={level}
        due={due}
        onSelect={onSetLevel}
        disabled={completionLoading}
        loading={completionLoading}
        emptyLabel="Отметить"
        sx={{ flex: 1, minWidth: 0, minHeight: 40 }}
      />
      <IconButton
        aria-label={isBookmarked ? 'Убрать из избранного' : 'В избранное'}
        aria-pressed={isBookmarked}
        onClick={onToggleBookmark}
        sx={[squareSx, isBookmarked && { color: c.warning }]}
      >
        {isBookmarked ? <BookmarkIcon fontSize="small" /> : <BookmarkBorderIcon fontSize="small" />}
      </IconButton>
      <IconButton aria-label="Скопировать ссылку на вопрос" onClick={onShare} sx={squareSx}>
        <LinkIcon fontSize="small" />
      </IconButton>
      <Button
        variant="contained"
        onClick={hasNext ? onNext : onAll}
        endIcon={hasNext ? <ArrowForwardIcon /> : undefined}
        sx={{ flex: 1, minWidth: 0, minHeight: 40 }}
      >
        {hasNext ? 'Далее' : 'К списку'}
      </Button>
    </Box>
  );
};
