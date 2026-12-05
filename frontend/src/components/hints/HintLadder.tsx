import { Box, Stack, Typography } from '@mui/material';
import { ChevronRight as ChevronIcon, LightbulbOutlined as LightbulbIcon } from '@mui/icons-material';
import { ContentRenderer } from '../ContentRenderer';
import { radius, useTokens } from '../../theme/tokens';
import { HINT_TITLES } from './ladder';

/** Ступени «1 · С чего зайти › 2 · План ответа › Ответ»: пройденные подсвечены. */
export const HintSteps = ({ total, taken, finalLabel = 'Ответ' }: { total: number; taken: number; finalLabel?: string }) => {
  const { c } = useTokens();
  const steps = [...HINT_TITLES.slice(0, total).map((title, i) => `${i + 1} · ${title}`), finalLabel];
  return (
    <Stack
      direction="row"
      alignItems="center"
      spacing={0.5}
      aria-label={`Подсказки: взято ${taken} из ${total}`}
      sx={{ flexWrap: 'wrap', rowGap: 0.5, justifyContent: 'center' }}
    >
      {steps.map((label, i) => {
        const done = i < taken;
        const next = i === taken && i < total;
        return (
          <Stack key={label} direction="row" alignItems="center" spacing={0.5}>
            {i > 0 && <ChevronIcon aria-hidden sx={{ fontSize: 16, color: c.textSubtle }} />}
            <Box
              component="span"
              sx={{
                px: 1, py: 0.25, borderRadius: 99, fontSize: '0.75rem', fontWeight: done ? 650 : 500, whiteSpace: 'nowrap',
                border: `1px ${next ? 'dashed' : 'solid'} ${done ? c.warning : c.border}`,
                bgcolor: done ? c.warningSoft : 'transparent',
                color: done ? c.warning : c.textMuted,
              }}
            >
              {label}
            </Box>
          </Stack>
        );
      })}
    </Stack>
  );
};

/** Открытые подсказки: каждая остаётся на экране отдельной карточкой. */
export const HintCards = ({ hints, taken }: { hints: string[]; taken: number }) => {
  const { c } = useTokens();
  if (taken <= 0) return null;
  return (
    <Stack spacing={1.25} role="region" aria-label="Подсказки" aria-live="polite">
      {hints.slice(0, taken).map((text, i) => (
        <Box
          key={i}
          sx={{
            px: { xs: 1.5, sm: 2 }, pt: 1.25, pb: 0.25, textAlign: 'left',
            borderLeft: `3px solid ${c.warning}`, borderRadius: `0 ${radius.md}px ${radius.md}px 0`, bgcolor: c.warningSoft,
            '& p:last-child': { mb: 1 },
          }}
        >
          <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mb: 0.5 }}>
            <LightbulbIcon sx={{ fontSize: 16, color: c.warning }} />
            <Typography sx={{ fontSize: '0.75rem', fontWeight: 700, color: c.warning }}>
              Подсказка {i + 1} · {HINT_TITLES[i]?.toLowerCase()}
            </Typography>
          </Stack>
          <ContentRenderer blocks={[{ type: 'paragraph', data: { text } }]} />
        </Box>
      ))}
    </Stack>
  );
};
