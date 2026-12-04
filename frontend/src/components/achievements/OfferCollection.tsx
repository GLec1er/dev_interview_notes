import { Link as RouterLink } from 'react-router-dom';
import { Box, Stack, Typography } from '@mui/material';
import { radius, useTokens } from '../../theme/tokens';
import { plural } from '../../utils/difficulty';
import { PassCard } from './PassCard';
import type { Badge } from './achievements';
import { GRADE_LABEL } from './companies';

const GRADE_ORDER = { senior: 0, middle: 1, junior: 2 } as const;

interface OfferCollectionProps {
  offers: Badge[];
  /** Сколько ближайших закрытых пропусков показать рядом с полученными. */
  nearest?: number;
  size?: 'sm' | 'md';
}

/**
 * Коллекция пропусков: полученные офферы (старшие грейды первыми) и ближайшие к получению.
 * Каждый пропуск ведёт на страницу компании.
 */
export const OfferCollection = ({ offers, nearest = 3, size = 'sm' }: OfferCollectionProps) => {
  const { c } = useTokens();
  const earned = offers
    .filter((o) => o.unlocked && o.offer)
    .sort((a, b) => GRADE_ORDER[a.offer!.grade] - GRADE_ORDER[b.offer!.grade]);
  const closest = offers
    .filter((o) => !o.unlocked && o.offer && o.target > 0)
    .sort((a, b) => a.target - a.progress - (b.target - b.progress) || b.progress - a.progress)
    .slice(0, nearest);
  const shown = [...earned, ...closest];

  return (
    <Box
      role="list"
      sx={{
        display: 'flex',
        gap: 2,
        overflowX: 'auto',
        pb: 1.5,
        pt: 0.5,
        px: 0.5,
        mx: -0.5,
        scrollSnapType: 'x mandatory',
        '&::-webkit-scrollbar': { height: 6 },
        '&::-webkit-scrollbar-thumb': { backgroundColor: c.borderStrong, borderRadius: 99 },
      }}
    >
      {shown.map((badge) => {
        const offer = badge.offer!;
        const left = badge.target - badge.progress;
        return (
          <Box
            role="listitem"
            key={badge.id}
            component={RouterLink}
            to={`/companies/${offer.companyId}/questions`}
            sx={{
              flexShrink: 0,
              scrollSnapAlign: 'start',
              textDecoration: 'none',
              color: 'inherit',
              borderRadius: `${radius.lg}px`,
              '&:focus-visible': { outline: `2px solid ${c.accent}`, outlineOffset: 4 },
            }}
          >
            <PassCard offer={offer} unlocked={badge.unlocked} left={left} size={size} showLeft={false} />
            <Stack sx={{ mt: 1, width: size === 'sm' ? 128 : 184 }}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: badge.unlocked ? c.text : c.textMuted, overflowWrap: 'anywhere' }}>
                {offer.name}
              </Typography>
              <Typography variant="caption" sx={{ color: c.textSubtle }}>
                {badge.unlocked
                  ? `${GRADE_LABEL[offer.grade]} · оффер`
                  : `ещё ${left} ${plural(left, ['вопрос', 'вопроса', 'вопросов'])}`}
              </Typography>
            </Stack>
          </Box>
        );
      })}
    </Box>
  );
};
