import { useState } from 'react';
import { Box, ButtonBase, Stack, Tooltip, Typography } from '@mui/material';
import { FlagRounded, LocalFireDepartmentRounded } from '@mui/icons-material';
import { useStreak } from '../../queries/study';
import { useTokens } from '../../theme/tokens';
import { DailyGoalMenu } from './DailyGoalMenu';
import { days } from './study';

/** Компактная строка «Сегодня 4 из 10 · серия 6 дней» для блока готовности на странице вопросов. */
export const StreakStrip = () => {
  const { c } = useTokens();
  const { data } = useStreak();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  if (!data) return null;

  const { daily_goal: goal, today_count: today, streak, active_today: active } = data;
  const done = goal !== null && today >= goal;
  const pct = goal ? Math.min(100, (today / goal) * 100) : 0;

  return (
    <Stack direction="row" alignItems="center" columnGap={1.5} rowGap={0.75} flexWrap="wrap" sx={{ mt: 1.5, fontSize: '.8rem', color: c.textMuted }}>
      <Tooltip describeChild title="Цель на день: сколько разных вопросов оценить. Нажмите, чтобы изменить">
        <ButtonBase
          onClick={(e) => setAnchor(e.currentTarget)}
          aria-label={goal ? `Цель на день: ${today} из ${goal}. Изменить` : 'Поставить цель на день'}
          sx={{
            gap: 0.75,
            px: 1,
            py: 0.4,
            borderRadius: 99,
            fontSize: 'inherit',
            color: done ? c.success : goal ? c.text : c.textMuted,
            border: `1px dashed ${goal ? 'transparent' : c.borderStrong}`,
            '&:hover': { bgcolor: c.surfaceHover },
            '&.Mui-focusVisible': { outline: `2px solid ${c.accent}`, outlineOffset: 2 },
          }}
        >
          <FlagRounded sx={{ fontSize: 15, color: done ? c.success : c.textSubtle }} />
          {goal ? (
            <>
              Сегодня{' '}
              <Box component="span" sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                {today} из {goal}
              </Box>
              <Box component="span" aria-hidden sx={{ width: 48, height: 4, borderRadius: 99, bgcolor: c.track, overflow: 'hidden' }}>
                <Box sx={{ width: `${pct}%`, height: '100%', bgcolor: done ? c.success : c.accent, transition: 'width .3s ease' }} />
              </Box>
            </>
          ) : (
            <>Поставить цель на день{today > 0 ? ` · сегодня ${today}` : ''}</>
          )}
        </ButtonBase>
      </Tooltip>
      {streak > 0 && (
        <Tooltip describeChild title={active ? 'Дней подряд с хотя бы одной оценкой' : 'Оцените сегодня хотя бы один вопрос, чтобы серия продолжилась'}>
          <Typography component="span" tabIndex={0} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, fontSize: 'inherit', color: active ? c.text : c.textMuted, cursor: 'help' }}>
            <LocalFireDepartmentRounded sx={{ fontSize: 16, color: active ? c.accent : c.textSubtle }} />
            серия {days(streak)}
          </Typography>
        </Tooltip>
      )}
      <DailyGoalMenu anchorEl={anchor} onClose={() => setAnchor(null)} goal={goal} />
    </Stack>
  );
};
