import { useEffect, useRef } from 'react';
import { Box, Button, Dialog, DialogActions, DialogContent, Stack, Typography, keyframes } from '@mui/material';
import { bitSay } from '../ui/bitVoice';
import { plural } from '../../utils/difficulty';
import { useTokens } from '../../theme/tokens';
import { BadgeMedal } from './BadgeMedal';
import { PassCard } from './PassCard';
import { TIER_LABEL } from './achievements';
import type { Badge } from './achievements';
import { GRADE_LABEL, GRADE_RARITY } from './companies';

const pop = keyframes`
  0% { transform: scale(.4) rotate(-12deg); opacity: 0; }
  60% { transform: scale(1.12) rotate(4deg); opacity: 1; }
  100% { transform: scale(1) rotate(0); }
`;
const shine = keyframes`
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
`;
/** Пропуск «выдают»: он прилетает сверху, переворачиваясь лицом к кандидату. */
const issue = keyframes`
  0% { transform: translateY(-60px) rotateY(180deg) scale(.7); opacity: 0; }
  55% { transform: translateY(6px) rotateY(-12deg) scale(1.04); opacity: 1; }
  100% { transform: translateY(0) rotateY(0) scale(1); }
`;
const fall = keyframes`
  0% { transform: translate3d(0, -20px, 0) rotate(0); opacity: 1; }
  100% { transform: translate3d(var(--dx), 340px, 0) rotate(var(--rot)); opacity: 0; }
`;

const CONFETTI = ['#E8B84A', '#E3A478', '#22C55E', '#3DD2FF', '#FF3D9A', '#A35DFF'];

const Confetti = () => (
  <Box aria-hidden sx={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none', '@media (prefers-reduced-motion: reduce)': { display: 'none' } }}>
    {Array.from({ length: 36 }, (_, i) => (
      <Box
        key={i}
        sx={{
          '--dx': `${((i * 37) % 80) - 40}px`,
          '--rot': `${(i * 97) % 720}deg`,
          position: 'absolute',
          top: 0,
          left: `${(i * 53) % 100}%`,
          width: i % 3 === 0 ? 6 : 8,
          height: i % 3 === 0 ? 10 : 5,
          borderRadius: i % 4 === 0 ? '50%' : 1,
          backgroundColor: CONFETTI[i % CONFETTI.length],
          animation: `${fall} ${1.6 + (i % 5) * 0.35}s ${(i % 9) * 0.12}s ease-in forwards`,
          opacity: 0,
        }}
      />
    ))}
  </Box>
);

/** Сколько остальных наград показать медалями. */
const REST_LIMIT = 7;

const GRADE_RANK = { senior: 3, middle: 2, junior: 1 } as const;
const TIER_RANK = { gold: 3, silver: 2, bronze: 1, milestone: 0 } as const;

/** Главная награда: оффер важнее значка, среди офферов — старший грейд. */
const pickTop = (badges: Badge[]) =>
  [...badges].sort(
    (a, b) =>
      (b.offer ? 10 + GRADE_RANK[b.offer.grade] : TIER_RANK[b.tier]) - (a.offer ? 10 + GRADE_RANK[a.offer.grade] : TIER_RANK[a.tier]),
  )[0];

const bitLine = (badges: Badge[], top: Badge) => {
  if (top.offer) {
    const more = badges.length > 1 ? ` И ещё ${badges.length - 1} ${plural(badges.length - 1, ['награда', 'награды', 'наград'])} сверху!` : '';
    return top.offer.grade === 'senior'
      ? `Оффер от ${top.offer.name}, Senior! Легендарный пропуск — бип-бип-БИП!${more}`
      : `Тебе оффер от ${top.offer.name}! Пропуск уже в коллекции.${more}`;
  }
  return badges.length === 1
    ? `Новый значок «${top.title}»! Бип-бип, горжусь.`
    : `Сразу ${badges.length} ${plural(badges.length, ['значок', 'значка', 'значков'])}! Главный — «${top.title}».`;
};

/** Поздравление с новыми значками и офферами: появляется, когда награда получена впервые. */
export const BadgeUnlockDialog = ({ badges, onClose }: { badges: Badge[]; onClose: () => void }) => {
  const { c } = useTokens();
  const open = badges.length > 0;
  const said = useRef('');
  const top = open ? pickTop(badges) : null;

  useEffect(() => {
    if (!open || !top) return;
    const key = badges.map((b) => b.id).join(',');
    if (said.current === key) return;
    said.current = key;
    bitSay(bitLine(badges, top), top.offer ? 'fire' : 'cheer', { move: 'spin' });
  }, [open, badges, top]);

  if (!open || !top) return null;
  // Значки коллекции важнее россыпи офферов: показываем их первыми, остальное — счётчиком
  const rest = badges.filter((b) => b.id !== top.id).sort((a, b) => Number(Boolean(a.offer)) - Number(Boolean(b.offer)));
  const shown = rest.slice(0, REST_LIMIT);
  const hidden = rest.length - shown.length;
  const offer = top.offer;

  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth aria-labelledby="badge-unlock-title">
      <DialogContent sx={{ pt: 4, textAlign: 'center', position: 'relative' }}>
        {offer && <Confetti />}
        {offer ? (
          <Box sx={{ display: 'grid', placeItems: 'center', mb: 2.5, perspective: '900px' }}>
            <Box sx={{ animation: `${issue} .9s cubic-bezier(.2,.9,.3,1.2) both`, '@media (prefers-reduced-motion: reduce)': { animation: 'none' } }}>
              <PassCard offer={offer} unlocked size="md" />
            </Box>
          </Box>
        ) : (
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
        )}
        <Typography variant="overline" sx={{ color: offer ? '#E8B84A' : c.accent }}>
          {offer
            ? `Оффер · ${GRADE_LABEL[offer.grade]} · ${GRADE_RARITY[offer.grade].toLowerCase()} пропуск`
            : rest.length === 0
              ? `Новый значок · ${TIER_LABEL[top.tier]}`
              : `Новые награды · ${badges.length}`}
        </Typography>
        <Typography id="badge-unlock-title" variant="h5" component="h2" sx={{ mt: 0.5, overflowWrap: 'anywhere' }}>
          {offer ? `Вам оффер от ${offer.name}!` : top.title}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>
          {offer ? (
            'Все вопросы компании пройдены. Именной пропуск добавлен в коллекцию.'
          ) : (
            <>
              {top.roadmapSlug ? `Роадмап «${top.group}» · ` : ''}
              {top.description}
              <Box component="span" sx={{ color: c.success, fontWeight: 600 }}>
                {' '}✓
              </Box>
            </>
          )}
        </Typography>
        {rest.length > 0 && (
          <Stack direction="row" spacing={1} justifyContent="center" sx={{ mt: 2.5, flexWrap: 'wrap', rowGap: 1 }}>
            {shown.map((b) => (
              <Stack key={b.id} alignItems="center" spacing={0.5} sx={{ width: 84 }}>
                <BadgeMedal tier={b.tier} glyph={b.glyph} unlocked size={44} />
                <Typography variant="caption" sx={{ lineHeight: 1.2, overflowWrap: 'anywhere' }}>
                  {b.title}
                </Typography>
              </Stack>
            ))}
            {hidden > 0 && (
              <Stack alignItems="center" justifyContent="center" sx={{ width: 84, height: 44 }}>
                <Typography variant="body2" sx={{ fontWeight: 700, color: c.textMuted }}>
                  +{hidden} ещё
                </Typography>
              </Stack>
            )}
          </Stack>
        )}
      </DialogContent>
      <DialogActions sx={{ justifyContent: 'center', pb: 3 }}>
        <Button variant="contained" onClick={onClose} autoFocus>
          {offer ? 'Принять оффер' : 'Забрать'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
