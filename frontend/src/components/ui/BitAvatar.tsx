import { Box } from '@mui/material';
import bit from '../../assets/mascot/bit.webp';
import { useBitPose } from './bitVoice';
import type { BitMood, BitMove } from './bitVoice';

const MOTION = '@media (prefers-reduced-motion: no-preference)';

/** Разовые движения: длительность и число повторов. */
const MOVES: Record<BitMove, string> = {
  hop: 'bit-hop .55s cubic-bezier(.3,.7,.4,1) 2',
  shake: 'bit-shake .45s ease-in-out 2',
  nod: 'bit-nod .45s ease-in-out 2',
  tilt: 'bit-tilt 1.1s ease-in-out 1',
  spin: 'bit-spin 1.1s cubic-bezier(.5,0,.3,1) 1',
  glanceL: 'bit-glance-l .5s ease-out 1',
  glanceR: 'bit-glance-r .5s ease-out 1',
  perk: 'bit-perk .35s ease-out 1',
  wake: 'bit-wake .9s ease-out 1',
};

/** Длительные состояния. */
const MOODS: Record<BitMood, string> = {
  idle: 'bit-greeting 10s ease-in-out infinite',
  listening: 'bit-listen .8s ease-in-out infinite alternate',
  thinking: 'bit-think 1.6s ease-in-out infinite',
  sleeping: 'bit-breathe 3.2s ease-in-out infinite',
};

const keyframes = {
  '@keyframes bit-greeting': {
    '0%, 19%, 100%': { transform: 'none' },
    '5%': { transform: 'translateX(-1px) rotate(-5deg)' },
    '7%': { transform: 'translateX(1px) rotate(4deg)' },
    '12%': { transform: 'translateY(2px) scaleY(.92) rotate(-2deg)' },
    '16%': { transform: 'translateY(-1px) rotate(2deg)' },
  },
  // кивает в такт печати
  '@keyframes bit-listen': {
    from: { transform: 'rotate(-2deg)' },
    to: { transform: 'translateY(1.5px) rotate(3deg) scaleY(.97)' },
  },
  // покачивается, «прокручивая» мысль
  '@keyframes bit-think': {
    '0%, 100%': { transform: 'rotate(0)' },
    '25%': { transform: 'rotate(-7deg) translateX(-1px)' },
    '75%': { transform: 'rotate(7deg) translateX(1px)' },
  },
  '@keyframes bit-breathe': {
    '0%, 100%': { transform: 'translateY(1px) scale(1, .95)' },
    '50%': { transform: 'translateY(0) scale(1, 1)' },
  },
  '@keyframes bit-hop': {
    '0%, 100%': { transform: 'none' },
    '20%': { transform: 'translateY(2px) scale(1.06, .88)' },
    '50%': { transform: 'translateY(-8px) scale(.95, 1.06)' },
    '80%': { transform: 'translateY(1px) scale(1.04, .94)' },
  },
  '@keyframes bit-shake': {
    '0%, 100%': { transform: 'none' },
    '20%': { transform: 'translateX(-3px) rotate(-6deg)' },
    '40%': { transform: 'translateX(3px) rotate(6deg)' },
    '60%': { transform: 'translateX(-2px) rotate(-3deg)' },
    '80%': { transform: 'translateX(2px) rotate(3deg)' },
  },
  '@keyframes bit-nod': {
    '0%, 100%': { transform: 'none' },
    '45%': { transform: 'translateY(3px) scaleY(.92) rotate(2deg)' },
  },
  '@keyframes bit-tilt': {
    '0%, 100%': { transform: 'none' },
    '30%, 70%': { transform: 'rotate(-11deg) translateX(-1px)' },
  },
  '@keyframes bit-spin': {
    '0%': { transform: 'none' },
    '60%': { transform: 'rotate(380deg) scale(.9)' },
    '75%': { transform: 'rotate(350deg)' },
    '88%': { transform: 'rotate(366deg)' },
    '100%': { transform: 'rotate(360deg)' },
  },
  '@keyframes bit-glance-l': {
    '0%, 100%': { transform: 'none' },
    '35%, 70%': { transform: 'translateX(-1px) rotate(-8deg)' },
  },
  '@keyframes bit-glance-r': {
    '0%, 100%': { transform: 'none' },
    '35%, 70%': { transform: 'translateX(1px) rotate(8deg)' },
  },
  '@keyframes bit-perk': {
    '0%, 100%': { transform: 'none' },
    '50%': { transform: 'translateY(-4px) scaleY(1.04)' },
  },
  '@keyframes bit-wake': {
    '0%': { transform: 'scale(1, .9)' },
    '35%': { transform: 'translateY(-5px) scale(.94, 1.12)' },
    '60%': { transform: 'translateY(0) rotate(-6deg)' },
    '80%': { transform: 'rotate(5deg)' },
    '100%': { transform: 'none' },
  },
  '@keyframes bit-wink': {
    '0%, 8%, 15%, 100%': { opacity: 0 },
    '9%, 13%': { opacity: 1 },
  },
  '@keyframes bit-blink': {
    '0%, 92%, 100%': { opacity: 0 },
    '94%, 97%': { opacity: 1 },
  },
  '@keyframes bit-zzz': {
    '0%': { opacity: 0, transform: 'translate(0, 4px) scale(.7)' },
    '30%': { opacity: 1 },
    '100%': { opacity: 0, transform: 'translate(6px, -10px) scale(1.1)' },
  },
};

/** Закрытый глаз: тёмная заплатка с полоской поверх нарисованного глаза. */
const Lid = ({ left, animation, shown }: { left: string; animation?: string; shown: boolean }) => (
  <Box
    component="span"
    sx={{
      position: 'absolute', top: '33.5%', left, width: '11%', height: '11.5%', borderRadius: '28%',
      bgcolor: '#34312d', opacity: shown ? 1 : 0, display: 'grid', placeItems: 'center',
      '&::after': { content: '""', width: '70%', minHeight: '1px', borderRadius: 2, bgcolor: '#b8eeac' },
      [MOTION]: animation && !shown ? { animation } : {},
    }}
  />
);

interface BitAvatarProps {
  /** Высота аватара; ширина считается по пропорциям картинки. */
  height?: number | Record<string, number>;
}

/**
 * Бит, который двигается: разовые движения (по репликам и кликам) поверх длительного состояния.
 * Два вложенных слоя, чтобы прыжок не сбрасывал покачивание «слушаю» и наоборот.
 */
export const BitAvatar = ({ height = { xs: 37, md: 42 } }: BitAvatarProps) => {
  const { move, moveId, mood } = useBitPose();
  const asleep = mood === 'sleeping';
  return (
    <Box
      component="span"
      aria-hidden
      data-bit-mood={mood}
      sx={{
        position: 'relative', height, aspectRatio: '197 / 250', flexShrink: 0, display: 'inline-block',
        // слой движения пересоздаётся на каждое движение: без этого клик, попавший между
        // нажатием и отпусканием на старый слой, терялся бы. Кликабельна обёртка, а не картинка.
        pointerEvents: 'none',
        transformOrigin: '50% 82%',
        transition: 'opacity .6s, filter .6s',
        opacity: asleep ? 0.7 : 1,
        filter: asleep ? 'saturate(.55)' : 'none',
        [MOTION]: { animation: MOODS[mood] },
        ...keyframes,
      }}
    >
      <Box
        key={moveId}
        component="span"
        data-bit-move={move ?? undefined}
        sx={{
          position: 'absolute', inset: 0, display: 'block', transformOrigin: '50% 82%',
          [MOTION]: move ? { animation: MOVES[move] } : {},
        }}
      >
        <Box component="img" decoding="async" src={bit} alt="" sx={{ display: 'block', width: '100%', height: '100%', objectFit: 'contain' }} />
        {/* подмигивает в покое, моргает, пока слушает, закрывает оба глаза во сне */}
        <Lid left="45.5%" shown={asleep} animation={mood === 'listening' ? 'bit-blink 2.4s linear infinite' : undefined} />
        <Lid left="70%" shown={asleep} animation={mood === 'idle' ? 'bit-wink 10s ease-in-out infinite' : mood === 'listening' ? 'bit-blink 2.4s linear infinite' : undefined} />
      </Box>
      {asleep && (
        <Box
          component="span"
          sx={{
            position: 'absolute', top: '-8%', right: '-18%', fontSize: '0.62rem', fontWeight: 800, color: '#9aa4b2',
            [MOTION]: { animation: 'bit-zzz 2.4s ease-out infinite' },
          }}
        >
          z
        </Box>
      )}
    </Box>
  );
};
