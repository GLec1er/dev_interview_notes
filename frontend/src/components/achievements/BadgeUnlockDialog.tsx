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
import { RoundStamp, Seal, VisaStamp } from './InkStamp';
import { PAPER, VISA_INK, VISA_SCOPE, paperPattern, roadmapInk, stampTilt } from './passport';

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
/** Штамп ставят с размаху: он падает на бумагу, бумага вздрагивает, чернила расходятся кругом. */
const slam = keyframes`
  0% { transform: scale(2.3); opacity: 0; filter: blur(3px); }
  42% { transform: scale(.93); opacity: 1; filter: blur(0); }
  58% { transform: scale(1.03); }
  100% { transform: scale(1); }
`;
const thud = keyframes`
  0%, 40% { transform: translateY(0); }
  47% { transform: translateY(3px) rotate(-.4deg); }
  62% { transform: translateY(-1px); }
  100% { transform: translateY(0); }
`;
const splash = keyframes`
  0%, 38% { transform: scale(.7); opacity: 0; }
  45% { opacity: .45; }
  100% { transform: scale(1.55); opacity: 0; }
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

/** Вес награды: оффер → виза ранга → медаль → экватор → штамп шага; внутри — по уровню. */
const weight = (b: Badge) => {
  if (b.offer) return 20 + GRADE_RANK[b.offer.grade];
  if (b.stamp?.kind === 'visa') return 10 + TIER_RANK[b.tier];
  if (b.stamp?.kind === 'equator') return 3;
  if (b.stamp?.kind === 'step') return 2 - (b.stamp.stepIndex ?? 0) / 100;
  return 5 + TIER_RANK[b.tier];
};

/** Главная награда: оффер важнее визы, виза важнее значка и штампа. */
const pickTop = (badges: Badge[]) => [...badges].sort((a, b) => weight(b) - weight(a))[0];

const stampInk = (b: Badge) => (b.stamp?.kind === 'visa' ? VISA_INK[b.tier as 'bronze' | 'silver' | 'gold'] : roadmapInk(b.roadmapSlug ?? '').ink);

/** Маленькая иконка награды в списке «ещё получено». */
const RestIcon = ({ badge }: { badge: Badge }) =>
  badge.stamp ? (
    <Seal ink={stampInk(badge)} glyph={badge.stamp.mark} unlocked size={44} />
  ) : (
    <BadgeMedal tier={badge.tier} glyph={badge.glyph} unlocked size={44} />
  );

const restTitle = (b: Badge) => (b.stamp?.kind === 'step' ? `Шаг ${b.stamp.mark}` : b.stamp?.kind === 'equator' ? 'Экватор' : b.title);

/** Лист паспорта, на который ставится штамп. */
const StampedPaper = ({ badge }: { badge: Badge }) => {
  const stamp = badge.stamp!;
  const ink = stampInk(badge);
  const roadmap = stamp.roadmapTitle.toUpperCase();
  const tilt = stampTilt(badge.id);
  const still = { '@media (prefers-reduced-motion: reduce)': { animation: 'none' } };
  return (
    <Box
      sx={{
        mx: 'auto',
        mb: 2.5,
        width: stamp.kind === 'visa' ? 300 : 236,
        maxWidth: '100%',
        height: stamp.kind === 'visa' ? 190 : 210,
        display: 'grid',
        placeItems: 'center',
        position: 'relative',
        borderRadius: 2,
        backgroundColor: PAPER,
        backgroundImage: paperPattern(ink),
        boxShadow: '0 14px 34px rgba(0,0,0,.45)',
        animation: `${thud} .9s ease-out both`,
        ...still,
      }}
    >
      <Typography sx={{ position: 'absolute', top: 10, left: 14, fontSize: 9.5, fontWeight: 800, letterSpacing: '.22em', color: ink, opacity: 0.6 }}>
        ПАСПОРТ РАЗРАБОТЧИКА
      </Typography>
      <Box
        aria-hidden
        sx={{
          position: 'absolute',
          width: 150,
          height: 150,
          borderRadius: '50%',
          border: `2px solid ${ink}`,
          animation: `${splash} .9s ease-out both`,
          ...still,
        }}
      />
      <Box sx={{ animation: `${slam} .7s cubic-bezier(.3,.7,.4,1) both`, ...still }}>
        {stamp.kind === 'visa' ? (
          <VisaStamp tier={badge.tier as 'bronze' | 'silver' | 'gold'} title={badge.title} roadmapTitle={stamp.roadmapTitle} unlocked width={250} rotate={tilt.rotate / 2} />
        ) : (
          <RoundStamp
            ink={ink}
            mark={stamp.mark}
            ring={stamp.kind === 'equator' ? 'ЭКВАТОР · ПОЛОВИНА ПУТИ · ЭКВАТОР · ПОЛОВИНА ПУТИ ·' : `${roadmap} · ШАГ ${stamp.mark} · ${roadmap} · ШАГ ${stamp.mark} ·`}
            label={stamp.kind === 'equator' ? 'ЭКВАТОР' : 'ПРОЙДЕН'}
            unlocked
            size={150}
            rotate={tilt.rotate}
          />
        )}
      </Box>
    </Box>
  );
};

const bitLine = (badges: Badge[], top: Badge) => {
  if (top.offer) {
    const more = badges.length > 1 ? ` И ещё ${badges.length - 1} ${plural(badges.length - 1, ['награда', 'награды', 'наград'])} сверху!` : '';
    return top.offer.grade === 'senior'
      ? `Оффер от ${top.offer.name}, Senior! Легендарный пропуск — бип-бип-БИП!${more}`
      : `Тебе оффер от ${top.offer.name}! Пропуск уже в коллекции.${more}`;
  }
  if (top.stamp?.kind === 'visa') return `Виза «${top.title}» в паспорте! Бип-бип, это уже серьёзно.`;
  if (top.stamp?.kind === 'equator') return `Экватор маршрута «${top.stamp.roadmapTitle}»! Половина пути позади.`;
  if (top.stamp?.kind === 'step') {
    return badges.length === 1
      ? `Штамп в паспорт: шаг ${top.stamp.mark} — «${top.stamp.caption}»!`
      : `Штампы в паспорт! Сразу ${badges.length} ${plural(badges.length, ['отметка', 'отметки', 'отметок'])}.`;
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
  const rest = badges.filter((b) => b.id !== top.id).sort((a, b) => Number(Boolean(a.offer)) - Number(Boolean(b.offer)) || weight(b) - weight(a));
  const shown = rest.slice(0, REST_LIMIT);
  const hidden = rest.length - shown.length;
  const offer = top.offer;
  const stamp = offer ? undefined : top.stamp;
  const overline = offer
    ? `Оффер · ${GRADE_LABEL[offer.grade]} · ${GRADE_RARITY[offer.grade].toLowerCase()} пропуск`
    : stamp?.kind === 'visa'
      ? `Виза · ${TIER_LABEL[top.tier]} · ${stamp.roadmapTitle}`
      : stamp
        ? `Штамп в паспорт · ${stamp.roadmapTitle}`
        : rest.length === 0
          ? `Новый значок · ${TIER_LABEL[top.tier]}`
          : `Новые награды · ${badges.length}`;
  const heading = offer
    ? `Вам оффер от ${offer.name}!`
    : stamp?.kind === 'visa'
      ? `Виза «${top.title}»`
      : stamp?.kind === 'equator'
        ? 'Полпути позади'
        : stamp
          ? `Шаг ${stamp.mark} пройден`
          : top.title;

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
        ) : stamp ? (
          <StampedPaper badge={top} />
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
          {overline}
        </Typography>
        <Typography id="badge-unlock-title" variant="h5" component="h2" sx={{ mt: 0.5, overflowWrap: 'anywhere' }}>
          {heading}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>
          {offer ? (
            'Все вопросы компании пройдены. Именной пропуск добавлен в коллекцию.'
          ) : stamp?.kind === 'step' ? (
            `«${stamp.caption}» — все вопросы шага закрыты. Штамп стоит в паспорте маршрута.`
          ) : stamp?.kind === 'visa' ? (
            `Роадмап «${stamp.roadmapTitle}»: ${VISA_SCOPE[top.tier as 'bronze' | 'silver' | 'gold'].toLowerCase()} — всё закрыто. Виза в паспорте.`
          ) : stamp?.kind === 'equator' ? (
            `Пройдена половина роадмапа «${stamp.roadmapTitle}». До финиша столько же — темп отличный.`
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
                <RestIcon badge={b} />
                <Typography variant="caption" sx={{ lineHeight: 1.2, overflowWrap: 'anywhere' }}>
                  {restTitle(b)}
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
          {offer ? 'Принять оффер' : stamp ? 'В паспорт' : 'Забрать'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
