import type { ReactNode } from 'react';
import { Box, Button, CircularProgress, IconButton, Stack, Switch, Tooltip, Typography, alpha } from '@mui/material';
import {
  ArrowForward as ArrowForwardIcon,
  Bookmark as BookmarkIcon,
  BookmarkBorder as BookmarkBorderIcon,
  CheckCircle as CheckCircleIcon,
  LinkRounded as LinkIcon,
  RadioButtonUnchecked as RadioButtonUncheckedIcon,
} from '@mui/icons-material';
import { fonts, layout, radius, useTokens } from '../../theme/tokens';
import { scrollToId } from './hooks';
import type { QuestionActionsProps } from './QuestionActions';

export interface RailOutlineItem {
  id: string;
  title: string;
  depth: 0 | 1;
}

export const Kbd = ({ children }: { children: ReactNode }) => {
  const { c } = useTokens();
  return (
    <Box
      component="kbd"
      sx={{
        display: 'inline-grid', placeItems: 'center', minWidth: 20, height: 20, px: 0.5,
        fontFamily: fonts.mono, fontSize: '0.6875rem', fontWeight: 600, lineHeight: 1,
        color: c.textMuted, bgcolor: c.surface2, border: `1px solid ${c.border}`, borderBottomWidth: 2,
        borderRadius: `${radius.xs}px`,
      }}
    >
      {children}
    </Box>
  );
};

const Hint = ({ k }: { k: string }) => (
  <Box component="span" sx={{ display: { xs: 'none', lg: 'inline-flex' }, ml: 'auto', pl: 1 }} aria-hidden>
    <Kbd>{k}</Kbd>
  </Box>
);

interface QuestionRailProps extends QuestionActionsProps {
  outline: RailOutlineItem[];
  activeId: string | null;
  practice: boolean;
  onTogglePractice: () => void;
  hasPrev: boolean;
}

export const QuestionRail = ({
  isCompleted,
  completionLoading,
  onToggleCompletion,
  isBookmarked,
  onToggleBookmark,
  onShare,
  hasNext,
  onNext,
  onAll,
  hasPrev,
  outline,
  activeId,
  practice,
  onTogglePractice,
}: QuestionRailProps) => {
  const { c, shadow } = useTokens();

  return (
    <Stack
      component="aside"
      aria-label="Действия и содержание"
      spacing={2}
      sx={{ position: 'sticky', top: layout.headerHeight + 24, maxHeight: `calc(100vh - ${layout.headerHeight + 48}px)`, overflowY: 'auto', pb: 1 }}
    >
      <Box sx={{ p: 1.5, border: `1px solid ${c.border}`, borderRadius: `${radius.xl}px`, bgcolor: c.surface, boxShadow: shadow.sm }}>
        <Stack spacing={1}>
          <Button
            fullWidth
            variant="outlined"
            onClick={onToggleCompletion}
            disabled={completionLoading}
            aria-pressed={isCompleted}
            startIcon={
              completionLoading ? <CircularProgress size={14} color="inherit" /> : isCompleted ? <CheckCircleIcon /> : <RadioButtonUncheckedIcon />
            }
            sx={[
              { justifyContent: 'flex-start', minHeight: 40 },
              isCompleted && { color: c.success, borderColor: alpha(c.success, 0.45), bgcolor: c.successSoft, '&:hover': { borderColor: c.success, bgcolor: c.successSoft } },
            ]}
          >
            {isCompleted ? 'Выполнено' : 'Отметить выполненным'}
            <Hint k="D" />
          </Button>
          <Stack direction="row" spacing={1}>
            <Button
              variant="outlined"
              onClick={onToggleBookmark}
              aria-pressed={isBookmarked}
              startIcon={isBookmarked ? <BookmarkIcon sx={{ color: c.warning }} /> : <BookmarkBorderIcon />}
              sx={{ flex: 1, justifyContent: 'flex-start', minHeight: 40 }}
            >
              {isBookmarked ? 'В избранном' : 'В избранное'}
              <Hint k="B" />
            </Button>
            <Tooltip title="Скопировать ссылку">
              <IconButton aria-label="Скопировать ссылку на вопрос" onClick={onShare} sx={{ width: 40, height: 40, border: `1px solid ${c.border}`, borderRadius: `${radius.md}px` }}>
                <LinkIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </Stack>
          <Button
            fullWidth
            variant="contained"
            onClick={hasNext ? onNext : onAll}
            endIcon={hasNext ? <ArrowForwardIcon /> : undefined}
            sx={{ minHeight: 42 }}
          >
            {hasNext ? 'Следующий вопрос' : 'Ко всем вопросам'}
          </Button>
        </Stack>
      </Box>

      {outline.length > 1 && (
        <Box component="nav" aria-label="Содержание">
          <Typography sx={{ px: 1.5, mb: 1, fontSize: '0.75rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: c.textSubtle }}>
            Содержание
          </Typography>
          <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, borderLeft: `1px solid ${c.border}`, ml: 1.5 }}>
            {outline.map((item) => {
              const active = item.id === activeId;
              return (
                <li key={item.id}>
                  <Box
                    component="a"
                    href={`#${item.id}`}
                    aria-current={active ? 'location' : undefined}
                    onClick={(event: React.MouseEvent) => {
                      event.preventDefault();
                      scrollToId(item.id);
                    }}
                    sx={{
                      display: 'block', ml: '-1px', py: 0.6, pr: 1, pl: item.depth ? 3 : 1.5,
                      borderLeft: `2px solid ${active ? c.accent : 'transparent'}`,
                      fontSize: item.depth ? '0.8125rem' : '0.875rem', fontWeight: active || !item.depth ? 600 : 400, lineHeight: 1.4,
                      color: active ? c.text : item.depth ? c.textMuted : c.text,
                      textDecoration: 'none', transition: 'color 120ms ease, border-color 120ms ease',
                      '&:hover': { color: c.text },
                      '&:focus-visible': { outline: `2px solid ${c.accent}`, outlineOffset: -2, borderRadius: `${radius.xs}px` },
                    }}
                  >
                    {item.title}
                  </Box>
                </li>
              );
            })}
          </Box>
        </Box>
      )}

      <Box sx={{ px: 1.5, py: 1.25, border: `1px solid ${c.border}`, borderRadius: `${radius.lg}px`, bgcolor: c.panel }}>
        <Stack direction="row" alignItems="center" spacing={1}>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography component="label" htmlFor="practice-switch" sx={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, cursor: 'pointer' }}>
              Режим тренировки
            </Typography>
            <Typography variant="caption" sx={{ display: 'block', color: c.textMuted, lineHeight: 1.4 }}>
              Ответ скрыт, пока вы не попробуете сами
            </Typography>
          </Box>
          <Switch id="practice-switch" size="small" checked={practice} onChange={onTogglePractice} />
        </Stack>
      </Box>

      <Box sx={{ display: { xs: 'none', lg: 'block' }, px: 1.5 }}>
        <Typography sx={{ mb: 0.75, fontSize: '0.75rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: c.textSubtle }}>
          Клавиши
        </Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: 1.25, rowGap: 0.75, alignItems: 'center', fontSize: '0.8125rem', color: c.textMuted }}>
          {hasNext && <><Kbd>N</Kbd><span>следующий вопрос</span></>}
          {hasPrev && <><Kbd>P</Kbd><span>предыдущий</span></>}
          <Kbd>D</Kbd><span>выполнено</span>
          <Kbd>B</Kbd><span>избранное</span>
          {practice && <><Kbd>A</Kbd><span>показать ответ</span></>}
        </Box>
      </Box>
    </Stack>
  );
};
