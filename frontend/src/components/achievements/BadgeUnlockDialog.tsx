import { useEffect, useRef } from 'react';
import { Box, Button, Dialog, DialogActions, DialogContent, Stack, Typography, keyframes } from '@mui/material';
import { bitSay } from '../ui/bitVoice';
import { plural } from '../../utils/difficulty';
import { useTokens } from '../../theme/tokens';
import { BadgeMedal } from './BadgeMedal';
import { TIER_LABEL } from './achievements';
import type { Badge } from './achievements';

const pop = keyframes`
  0% { transform: scale(.4) rotate(-12deg); opacity: 0; }
  60% { transform: scale(1.12) rotate(4deg); opacity: 1; }
  100% { transform: scale(1) rotate(0); }
`;
const shine = keyframes`
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
`;

/** Поздравление с новыми значками: появляется, когда значок получен впервые. */
export const BadgeUnlockDialog = ({ badges, onClose }: { badges: Badge[]; onClose: () => void }) => {
  const { c } = useTokens();
  const open = badges.length > 0;
  const said = useRef('');
  const top = badges.find((b) => b.tier === 'gold') ?? badges.find((b) => b.tier === 'silver') ?? badges[0];

  useEffect(() => {
    if (!open) return;
    const key = badges.map((b) => b.id).join(',');
    if (said.current === key) return;
    said.current = key;
    const text =
      badges.length === 1
        ? `Новый значок «${badges[0].title}»! Бип-бип, горжусь.`
        : `Сразу ${badges.length} ${plural(badges.length, ['значок', 'значка', 'значков'])}! Главный — «${top.title}».`;
    bitSay(text, 'cheer', { move: 'spin' });
  }, [open, badges, top]);

  if (!open) return null;
  const single = badges.length === 1;

  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth aria-labelledby="badge-unlock-title">
      <DialogContent sx={{ pt: 4, textAlign: 'center' }}>
        <Box sx={{ position: 'relative', display: 'grid', placeItems: 'center', mb: 2, height: 132 }}>
          <Box
            aria-hidden
            sx={{
              position: 'absolute',
              width: 132,
              height: 132,
              borderRadius: '50%',
              background: `conic-gradient(from 0deg, transparent, ${c.accentSoft}, transparent 30%, ${c.accentSoft}, transparent 60%, ${c.accentSoft}, transparent)`,
              animation: `${shine} 8s linear infinite`,
              '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
            }}
          />
          <Box sx={{ animation: `${pop} .6s cubic-bezier(.2,.9,.3,1.3) both`, '@media (prefers-reduced-motion: reduce)': { animation: 'none' } }}>
            <BadgeMedal tier={top.tier} glyph={top.glyph} unlocked size={104} />
          </Box>
        </Box>
        <Typography variant="overline" sx={{ color: c.accent }}>
          {single ? `Новый значок · ${TIER_LABEL[top.tier]}` : `Новые значки · ${badges.length}`}
        </Typography>
        <Typography id="badge-unlock-title" variant="h5" component="h2" sx={{ mt: 0.5, overflowWrap: 'anywhere' }}>
          {top.title}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>
          {top.group !== 'Общие' ? `Роадмап «${top.group}» · ` : ''}
          {top.description}
          <Box component="span" sx={{ color: c.success, fontWeight: 600 }}>
            {' '}✓
          </Box>
        </Typography>
        {!single && (
          <Stack direction="row" spacing={1} justifyContent="center" sx={{ mt: 2.5, flexWrap: 'wrap', rowGap: 1 }}>
            {badges
              .filter((b) => b.id !== top.id)
              .map((b) => (
                <Stack key={b.id} alignItems="center" spacing={0.5} sx={{ width: 84 }}>
                  <BadgeMedal tier={b.tier} glyph={b.glyph} unlocked size={44} />
                  <Typography variant="caption" sx={{ lineHeight: 1.2, overflowWrap: 'anywhere' }}>
                    {b.title}
                  </Typography>
                </Stack>
              ))}
          </Stack>
        )}
      </DialogContent>
      <DialogActions sx={{ justifyContent: 'center', pb: 3 }}>
        <Button variant="contained" onClick={onClose} autoFocus>
          Забрать
        </Button>
      </DialogActions>
    </Dialog>
  );
};
