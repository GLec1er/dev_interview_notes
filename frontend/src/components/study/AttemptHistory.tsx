import { Fragment } from 'react';
import { Box, Stack, Tooltip, Typography } from '@mui/material';
import { TrendingDownRounded, TrendingFlatRounded, TrendingUpRounded } from '@mui/icons-material';
import { useQuestionHistory } from '../../queries/study';
import { useTokens } from '../../theme/tokens';
import { MasteryIcon } from '../ui/Mastery';
import { MASTERY_LABEL, useMasteryColor } from '../ui/masteryLevels';
import { ScoreBadge } from '../interview/ScoreBadge';
import { attemptDate, attemptsTitle, historySummary, trendOf } from './study';

const TREND = {
  up: { Icon: TrendingUpRounded, label: 'Растёт' },
  down: { Icon: TrendingDownRounded, label: 'Просело' },
  flat: { Icon: TrendingFlatRounded, label: 'Держится' },
} as const;

const TrendIcon = ({ trend }: { trend: keyof typeof TREND }) => {
  const { Icon } = TREND[trend];
  return <Icon sx={{ fontSize: 16 }} />;
};

/** «Пробовал 3 раза: ✗ 2 дек → ◐ 3 дек · 6/10 → ✓ 5 дек · 8/10» — динамика, а не только последняя отметка. */
export const AttemptHistory = ({ questionId }: { questionId: string }) => {
  const { c } = useTokens();
  const color = useMasteryColor();
  const history = useQuestionHistory(questionId);
  const items = history.data ?? [];
  if (!history.isSuccess || items.length === 0) return null;
  const trend = trendOf(items);
  // Длинная история: первые оценки сворачиваем, видно начало и последние шаги
  const shown = items.length > 6 ? [items[0], null, ...items.slice(-4)] : items;

  return (
    <Box aria-label={historySummary(items)} role="group">
      <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 0.75 }}>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {attemptsTitle(items.length)}
        </Typography>
        {trend && (
          <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.4, fontSize: '.75rem', color: trend === 'up' ? c.success : trend === 'down' ? c.danger : c.textMuted }}>
            <TrendIcon trend={trend} />
            {TREND[trend].label}
          </Box>
        )}
      </Stack>
      <Stack direction="row" alignItems="center" flexWrap="wrap" columnGap={0.75} rowGap={0.75}>
        {shown.map((item, i) => (
          <Fragment key={item ? item.created_at : 'gap'}>
            {i > 0 && (
              <Box component="span" aria-hidden sx={{ color: c.textSubtle, fontSize: '.8rem' }}>
                →
              </Box>
            )}
            {item ? (
              <Tooltip title={`${MASTERY_LABEL[item.level]} · ${new Date(item.created_at).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}${item.ai_score !== null ? ` · ИИ ${item.ai_score}/10` : ''}`}>
                <Box
                  component="span"
                  tabIndex={0}
                  sx={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 0.5,
                    pl: 0.5,
                    pr: 0.75,
                    py: 0.25,
                    borderRadius: 99,
                    fontSize: '.75rem',
                    color: c.textMuted,
                    bgcolor: color(item.level).bg,
                    '&:focus-visible': { outline: `2px solid ${c.accent}` },
                  }}
                >
                  <MasteryIcon level={item.level} fontSize="inherit" sx={{ fontSize: 15, color: color(item.level).fg }} />
                  {attemptDate(item.created_at)}
                  {item.ai_score !== null && <ScoreBadge score={item.ai_score} size="sm" />}
                </Box>
              </Tooltip>
            ) : (
              <Box component="span" sx={{ color: c.textSubtle, fontSize: '.75rem' }}>
                ещё {items.length - 5}
              </Box>
            )}
          </Fragment>
        ))}
      </Stack>
    </Box>
  );
};
