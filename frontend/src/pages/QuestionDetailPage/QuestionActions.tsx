import { Box, Button, CircularProgress, IconButton, Stack, Tooltip, alpha } from '@mui/material';
import {
  ArrowForward as ArrowForwardIcon,
  Bookmark as BookmarkIcon,
  BookmarkBorder as BookmarkBorderIcon,
  CheckCircle as CheckCircleIcon,
  LinkRounded as LinkIcon,
  RadioButtonUnchecked as RadioButtonUncheckedIcon,
} from '@mui/icons-material';
import { useTokens } from '../../theme/tokens';

export interface QuestionActionsProps {
  isCompleted: boolean;
  completionLoading: boolean;
  onToggleCompletion: () => void;
  isBookmarked: boolean;
  onToggleBookmark: () => void;
  onShare: () => void;
  hasNext: boolean;
  onNext: () => void;
  onAll: () => void;
}

const useActionStyles = (isCompleted: boolean) => {
  const { c } = useTokens();
  return {
    c,
    completedSx: isCompleted
      ? { color: c.success, borderColor: alpha(c.success, 0.4), '&:hover': { borderColor: c.success } }
      : {},
    squareSx: { width: 40, height: 40, flexShrink: 0, border: `1px solid ${c.border}` },
  };
};

const CompletionIcon = ({ loading, completed }: { loading: boolean; completed: boolean }) => {
  if (loading) return <CircularProgress size={14} color="inherit" />;
  return completed ? <CheckCircleIcon /> : <RadioButtonUncheckedIcon />;
};

export const DesktopActions = ({
  isCompleted,
  completionLoading,
  onToggleCompletion,
  isBookmarked,
  onToggleBookmark,
  onShare,
  hasNext,
  onNext,
}: QuestionActionsProps) => {
  const { c, completedSx, squareSx } = useActionStyles(isCompleted);

  return (
    <Stack direction="row" spacing={1} alignItems="center" sx={{ display: { xs: 'none', md: 'flex', lg: 'none' }, mt: 3 }}>
      <Button
        variant="outlined"
        onClick={onToggleCompletion}
        disabled={completionLoading}
        startIcon={<CompletionIcon loading={completionLoading} completed={isCompleted} />}
        sx={completedSx}
      >
        {isCompleted ? 'Выполнено' : 'Отметить выполненным'}
      </Button>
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
  isCompleted,
  completionLoading,
  onToggleCompletion,
  isBookmarked,
  onToggleBookmark,
  onShare,
  hasNext,
  onNext,
  onAll,
}: QuestionActionsProps) => {
  const { c, completedSx, squareSx } = useActionStyles(isCompleted);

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
      <Button
        variant="outlined"
        onClick={onToggleCompletion}
        disabled={completionLoading}
        startIcon={<CompletionIcon loading={completionLoading} completed={isCompleted} />}
        sx={{ flex: 1, minWidth: 0, minHeight: 40, ...completedSx }}
      >
        {isCompleted ? 'Выполнено' : 'Отметить'}
      </Button>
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
