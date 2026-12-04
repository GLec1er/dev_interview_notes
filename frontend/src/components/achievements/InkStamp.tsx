import { useId } from 'react';
import { Box, keyframes } from '@mui/material';
import type { SxProps, Theme } from '@mui/material';
import type { BadgeTier } from './achievements';
import { PAPER, VISA_INK, VISA_SCOPE } from './passport';

/**
 * Чернильная фактура: шум выедает краску пятнами, а лёгкое смещение делает край неровным —
 * как у настоящего резинового штампа.
 */
const InkFilter = ({ id, seed = 3 }: { id: string; seed?: number }) => (
  <filter id={id} x="-5%" y="-5%" width="110%" height="110%">
    <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed={seed} result="noise" />
    <feColorMatrix in="noise" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -2.6 0 0 0 2.35" result="speckle" />
    <feComposite in="SourceGraphic" in2="speckle" operator="in" result="inked" />
    <feTurbulence type="turbulence" baseFrequency="0.05" numOctaves="1" seed={seed + 7} result="wobble" />
    <feDisplacementMap in="inked" in2="wobble" scale="2.2" xChannelSelector="R" yChannelSelector="G" />
  </filter>
);

const shimmer = keyframes`
  0% { background-position: 160% 0; }
  100% { background-position: -60% 0; }
`;

interface RoundStampProps {
  ink: string;
  /** Центр: номер шага, «½», знак роадмапа. */
  mark: string;
  /** Надпись по кругу. */
  ring: string;
  /** Строка под знаком: «ПРОЙДЕН», «ЭКВАТОР». */
  label?: string;
  unlocked: boolean;
  size?: number;
  rotate?: number;
  sx?: SxProps<Theme>;
}

/** Круглый штамп за шаг или экватор. Пока шаг не пройден — пунктирное место под штамп. */
export const RoundStamp = ({ ink, mark, ring, label = 'ПРОЙДЕН', unlocked, size = 104, rotate = 0, sx }: RoundStampProps) => {
  const uid = useId().replace(/:/g, '');
  const markSize = mark.length >= 3 ? 24 : mark.length === 2 ? 32 : 38;

  if (!unlocked) {
    return (
      <Box component="svg" viewBox="0 0 120 120" aria-hidden sx={[{ width: size, height: size, display: 'block', flexShrink: 0 }, ...(Array.isArray(sx) ? sx : [sx])]}>
        <circle cx="60" cy="60" r="52" fill="none" stroke={ink} strokeOpacity=".28" strokeWidth="1.6" strokeDasharray="5 5" />
        <text x="60" y="60" textAnchor="middle" dominantBaseline="central" fontSize={markSize} fontWeight="800" fill={ink} fillOpacity=".2" fontFamily="'Arial Narrow', Arial, sans-serif">
          {mark}
        </text>
      </Box>
    );
  }

  return (
    <Box
      component="svg"
      viewBox="0 0 120 120"
      aria-hidden
      sx={[{ width: size, height: size, display: 'block', flexShrink: 0, transform: `rotate(${rotate}deg)`, mixBlendMode: 'multiply' }, ...(Array.isArray(sx) ? sx : [sx])]}
    >
      <defs>
        <InkFilter id={`ink-${uid}`} seed={(mark.charCodeAt(0) % 9) + 1} />
        <path id={`ring-${uid}`} d="M 60 60 m -46 0 a 46 46 0 1 1 92 0 a 46 46 0 1 1 -92 0" />
      </defs>
      <g filter={`url(#ink-${uid})`} fill={ink} stroke={ink} opacity=".92">
        <circle cx="60" cy="60" r="56" fill="none" strokeWidth="3.4" />
        <circle cx="60" cy="60" r="38" fill="none" strokeWidth="1.3" />
        <text fontSize="9.6" fontWeight="700" letterSpacing=".5" stroke="none" fontFamily="'Arial Narrow', Arial, sans-serif">
          <textPath href={`#ring-${uid}`} textLength={2 * Math.PI * 46 - 6} lengthAdjust="spacing">
            {ring}
          </textPath>
        </text>
        <text x="60" y={label ? 56 : 61} textAnchor="middle" dominantBaseline="central" fontSize={markSize} fontWeight="800" stroke="none" fontFamily="'Arial Narrow', Arial, sans-serif">
          {mark}
        </text>
        {label && (
          <text x="60" y="80" textAnchor="middle" fontSize="7.6" fontWeight="800" letterSpacing="1.4" stroke="none" fontFamily="Arial, sans-serif">
            {label}
          </text>
        )}
      </g>
    </Box>
  );
};

type RankTier = Exclude<BadgeTier, 'milestone'>;

interface VisaStampProps {
  tier: RankTier;
  title: string;
  roadmapTitle: string;
  unlocked: boolean;
  progress?: number;
  target?: number;
  width?: number;
  rotate?: number;
  sx?: SxProps<Theme>;
}

const STARS: Record<RankTier, string> = { bronze: '★', silver: '★ ★', gold: '★ ★ ★' };

/** Виза ранга: прямоугольный штамп. Золотая — с фольгой, по которой пробегает блик. */
export const VisaStamp = ({ tier, title, roadmapTitle, unlocked, progress = 0, target = 0, width = 220, rotate = 0, sx }: VisaStampProps) => {
  const uid = useId().replace(/:/g, '');
  const ink = VISA_INK[tier];
  const upper = title.toUpperCase();
  // Длинное название ранга сжимаем, чтобы оно влезло в рамку
  const titleSize = 21;
  const fits = upper.length * titleSize * 0.6 <= 176;

  return (
    <Box
      sx={[
        {
          position: 'relative',
          width,
          aspectRatio: '200 / 112',
          flexShrink: 0,
          transform: unlocked ? `rotate(${rotate}deg)` : 'none',
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      <Box component="svg" viewBox="0 0 200 112" aria-hidden sx={{ width: '100%', height: '100%', display: 'block', mixBlendMode: unlocked ? 'multiply' : 'normal' }}>
        {unlocked && (
          <defs>
            <InkFilter id={`ink-${uid}`} seed={tier.length + 2} />
          </defs>
        )}
        <g
          filter={unlocked ? `url(#ink-${uid})` : undefined}
          fill={ink}
          stroke={ink}
          opacity={unlocked ? 0.93 : 1}
          fontFamily="'Arial Narrow', Arial, sans-serif"
        >
          <rect x="3" y="3" width="194" height="106" rx="12" fill="none" strokeWidth={unlocked ? 3.2 : 1.6} strokeOpacity={unlocked ? 1 : 0.3} strokeDasharray={unlocked ? undefined : '6 5'} />
          {unlocked && <rect x="10" y="10" width="180" height="92" rx="7" fill="none" strokeWidth="1.1" />}
          <g fillOpacity={unlocked ? 1 : 0.32} stroke="none">
            <text x="20" y="29" fontSize="10" fontWeight="800" letterSpacing="2.2">
              ВИЗА · VISA
            </text>
            <text x="180" y="29" textAnchor="end" fontSize="10" letterSpacing="1">
              {STARS[tier]}
            </text>
            <text
              x="100"
              y="60"
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={titleSize}
              fontWeight="800"
              letterSpacing=".5"
              {...(fits ? {} : { textLength: 172, lengthAdjust: 'spacingAndGlyphs' })}
            >
              {upper}
            </text>
            <text x="20" y="92" fontSize="8.4" fontWeight="700" letterSpacing="1.2">
              {roadmapTitle.toUpperCase().slice(0, 18)}
            </text>
            <text x="180" y="92" textAnchor="end" fontSize="8.4" letterSpacing=".6">
              {unlocked ? VISA_SCOPE[tier].toUpperCase() : `${progress} / ${target}`}
            </text>
          </g>
        </g>
      </Box>
      {unlocked && tier === 'gold' && (
        <Box
          aria-hidden
          sx={{
            position: 'absolute',
            inset: 0,
            borderRadius: `${(12 / 200) * width}px`,
            pointerEvents: 'none',
            background: 'linear-gradient(105deg, transparent 35%, rgba(255,236,170,.75) 48%, rgba(255,255,255,.9) 50%, rgba(255,236,170,.75) 52%, transparent 65%)',
            backgroundSize: '250% 100%',
            mixBlendMode: 'soft-light',
            animation: `${shimmer} 3.6s ease-in-out infinite`,
            '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
          }}
        />
      )}
    </Box>
  );
};

interface SealProps {
  ink: string;
  glyph: string;
  unlocked: boolean;
  size?: number;
}

/** Маленькая печать на кремовом кружке: ранг в карточке роадмапа, шапке и на финише карты. */
export const Seal = ({ ink, glyph, unlocked, size = 28 }: SealProps) => {
  const uid = useId().replace(/:/g, '');
  const fontSize = glyph.length >= 4 ? 22 : glyph.length === 3 ? 27 : glyph.length === 2 ? 34 : 42;
  return (
    <Box component="svg" viewBox="0 0 100 100" aria-hidden sx={{ width: size, height: size, display: 'block', flexShrink: 0 }}>
      <defs>{unlocked && <InkFilter id={`ink-${uid}`} />}</defs>
      <circle cx="50" cy="50" r="49" fill={unlocked ? PAPER : 'transparent'} stroke={unlocked ? 'none' : 'currentColor'} strokeOpacity=".35" strokeWidth="3" strokeDasharray={unlocked ? undefined : '7 6'} />
      <g filter={unlocked ? `url(#ink-${uid})` : undefined} fill={unlocked ? ink : 'currentColor'} stroke={unlocked ? ink : 'none'} opacity={unlocked ? 0.95 : 0.4}>
        {unlocked && <circle cx="50" cy="50" r="40" fill="none" strokeWidth="5" />}
        {unlocked && <circle cx="50" cy="50" r="31" fill="none" strokeWidth="2" />}
        <text x="50" y="52" textAnchor="middle" dominantBaseline="central" fontSize={fontSize} fontWeight="800" stroke="none" fontFamily="'Arial Narrow', Arial, sans-serif">
          {glyph}
        </text>
      </g>
    </Box>
  );
};
