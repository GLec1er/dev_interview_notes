import { useRef } from 'react';
import type { PointerEvent } from 'react';
import { Box, Typography, keyframes } from '@mui/material';
import { LockOutlined as LockIcon } from '@mui/icons-material';
import { useAuth } from '../../context/auth-context';
import { CompanyLogo } from '../../pages/CompaniesPage/CompanyLogo';
import { plural } from '../../utils/difficulty';
import type { OfferInfo } from './achievements';
import { GRADE_LABEL, GRADE_RARITY, barcode } from './companies';
import { useBrandPalette } from './brandColors';

const SIZES = { sm: 128, md: 184, lg: 248 } as const;

const sweep = keyframes`
  0% { background-position: 0% 50%; }
  100% { background-position: 200% 50%; }
`;

/** Плёнка поверх карточки: у Junior лёгкий матовый блик, у Middle золотая фольга, у Senior голограмма. */
const FOIL: Record<OfferInfo['grade'], string> = {
  junior: 'linear-gradient(115deg, transparent 30%, rgba(255,255,255,.22) 45%, transparent 60%)',
  middle:
    'linear-gradient(115deg, transparent 20%, rgba(255,214,120,.45) 38%, rgba(255,248,214,.55) 46%, rgba(214,160,60,.4) 54%, transparent 72%)',
  senior:
    'linear-gradient(115deg, rgba(255,0,128,.35), rgba(255,170,0,.35), rgba(80,255,140,.35), rgba(0,200,255,.4), rgba(160,80,255,.38), rgba(255,0,128,.35))',
};

const RIM: Record<OfferInfo['grade'], string> = {
  junior: 'linear-gradient(135deg, #9aa1ad, #e6e9ef 50%, #8d93a0)',
  middle: 'linear-gradient(135deg, #b7812a, #ffe39a 50%, #b7812a)',
  senior: 'conic-gradient(from 0deg, #ff3d9a, #ffb43d, #5dff9a, #3dd2ff, #a35dff, #ff3d9a)',
};

interface PassCardProps {
  offer: OfferInfo;
  unlocked: boolean;
  /** Сколько вопросов осталось до оффера (для закрытого пропуска). */
  left?: number;
  size?: keyof typeof SIZES;
  /** Наклон и блик за курсором. */
  interactive?: boolean;
  /** Писать на закрытом пропуске, сколько осталось (в коллекции это есть в подписи). */
  showLeft?: boolean;
}

/**
 * Именной пропуск сотрудника — награда за оффер. Вертикальная карточка на ланъярде:
 * логотип, имя кандидата, грейд, штрихкод. Закрытый пропуск — серый силуэт с замком.
 */
export const PassCard = ({ offer, unlocked, left = 0, size = 'md', interactive = true, showLeft = true }: PassCardProps) => {
  const { user } = useAuth();
  const ref = useRef<HTMLDivElement>(null);
  const width = SIZES[size];
  const k = width / 184;
  const brand = useBrandPalette(offer.slug, offer.logoUrl);
  const holder = [user?.first_name, user?.last_name].filter(Boolean).join(' ') || 'Кандидат';
  const bars = barcode(offer.companyId);

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el || !interactive || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    el.style.setProperty('--ry', `${(x - 0.5) * 18}deg`);
    el.style.setProperty('--rx', `${(0.5 - y) * 14}deg`);
    el.style.setProperty('--mx', `${x * 100}%`);
    el.style.setProperty('--my', `${y * 100}%`);
  };
  const onLeave = () => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty('--ry', '0deg');
    el.style.setProperty('--rx', '0deg');
    el.style.setProperty('--mx', '50%');
    el.style.setProperty('--my', '50%');
  };

  return (
    <Box
      ref={ref}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      role="img"
      aria-label={
        unlocked
          ? `Пропуск ${offer.name}: оффер получен, грейд ${GRADE_LABEL[offer.grade]}`
          : `Пропуск ${offer.name}: закрыт, до оффера ${left} ${plural(left, ['вопрос', 'вопроса', 'вопросов'])}`
      }
      sx={{
        '--rx': '0deg',
        '--ry': '0deg',
        '--mx': '50%',
        '--my': '50%',
        width,
        aspectRatio: '5 / 8',
        flexShrink: 0,
        position: 'relative',
        borderRadius: `${14 * k}px`,
        p: `${2 * k}px`,
        background: unlocked ? RIM[offer.grade] : 'linear-gradient(135deg, #3f3f46, #27272a)',
        transform: 'perspective(900px) rotateX(var(--rx)) rotateY(var(--ry))',
        transition: 'transform .25s ease-out, box-shadow .25s ease',
        boxShadow: unlocked
          ? `0 ${10 * k}px ${30 * k}px rgba(0,0,0,.45), 0 0 ${26 * k}px ${brand.glow}`
          : '0 6px 16px rgba(0,0,0,.35)',
        userSelect: 'none',
        '@media (prefers-reduced-motion: reduce)': { transform: 'none' },
      }}
    >
      <Box
        sx={{
          position: 'relative',
          height: '100%',
          borderRadius: `${12 * k}px`,
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          backgroundColor: '#f7f5f1',
          color: '#18181b',
          filter: unlocked ? 'none' : 'grayscale(1) brightness(.62)',
          opacity: unlocked ? 1 : 0.7,
        }}
      >
        {/* шапка с прорезью для ланъярда */}
        <Box
          sx={{
            alignSelf: 'stretch',
            flexShrink: 0,
            height: `${46 * k}px`,
            background: brand.header,
            borderBottom: `${3 * k}px solid ${brand.accent}`,
            position: 'relative',
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            px: `${10 * k}px`,
            pb: `${7 * k}px`,
          }}
        >
          <Box
            sx={{
              position: 'absolute',
              top: `${9 * k}px`,
              left: '50%',
              transform: 'translateX(-50%)',
              width: `${34 * k}px`,
              height: `${7 * k}px`,
              borderRadius: 99,
              backgroundColor: 'rgba(0,0,0,.45)',
              boxShadow: 'inset 0 1px 2px rgba(0,0,0,.6)',
            }}
          />
          <Typography sx={{ color: '#fff', fontSize: 9 * k, fontWeight: 800, letterSpacing: '.18em' }}>OFFER</Typography>
          <Typography
            sx={{
              color: brand.onAccent,
              fontSize: 8.5 * k,
              fontWeight: 800,
              px: `${6 * k}px`,
              py: `${1.5 * k}px`,
              borderRadius: 99,
              backgroundColor: brand.accent,
              letterSpacing: '.06em',
            }}
          >
            {GRADE_LABEL[offer.grade].toUpperCase()}
          </Typography>
        </Box>

        {/* логотип целиком под шапкой, чтобы его ничего не перекрывало */}
        <Box sx={{ mt: `${16 * k}px`, borderRadius: `${12 * k}px`, boxShadow: '0 2px 10px rgba(0,0,0,.12)', lineHeight: 0 }}>
          <CompanyLogo company={{ slug: offer.slug, name: offer.name, logo_url: offer.logoUrl }} size={Math.round(60 * k)} />
        </Box>

        <Typography
          sx={{ mt: `${8 * k}px`, px: `${8 * k}px`, fontSize: 15 * k, fontWeight: 800, lineHeight: 1.15, textAlign: 'center', overflowWrap: 'anywhere' }}
        >
          {offer.name}
        </Typography>
        <Box sx={{ mt: 'auto', alignSelf: 'stretch', px: `${10 * k}px`, pb: `${8 * k}px` }}>
          <Typography sx={{ fontSize: 7.5 * k, color: '#71717a', letterSpacing: '.12em', fontWeight: 700 }}>СОТРУДНИК</Typography>
          <Typography sx={{ fontSize: 11.5 * k, fontWeight: 700, lineHeight: 1.2, overflowWrap: 'anywhere' }}>{holder}</Typography>
          <Typography sx={{ fontSize: 9 * k, color: '#52525b' }}>{GRADE_LABEL[offer.grade]} Developer</Typography>
          <Box sx={{ display: 'flex', alignItems: 'flex-end', gap: `${1 * k}px`, height: `${18 * k}px`, mt: `${7 * k}px` }} aria-hidden>
            {bars.map((w, i) => (
              <Box key={i} sx={{ width: w * k, height: i % 7 === 0 ? '100%' : '82%', backgroundColor: '#18181b', flexShrink: 0 }} />
            ))}
          </Box>
          <Typography sx={{ mt: `${2 * k}px`, fontSize: 7 * k, color: '#a1a1aa', fontFamily: 'ui-monospace, monospace' }}>
            {GRADE_RARITY[offer.grade]} · {offer.questions} {plural(offer.questions, ['вопрос', 'вопроса', 'вопросов'])}
          </Typography>
        </Box>

        {unlocked && (
          <Box
            aria-hidden
            sx={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
              backgroundImage: FOIL[offer.grade],
              backgroundSize: '200% 100%',
              backgroundPosition: 'var(--mx) var(--my)',
              mixBlendMode: offer.grade === 'senior' ? 'color-dodge' : 'soft-light',
              opacity: offer.grade === 'junior' ? 0.8 : 0.9,
              animation: offer.grade === 'senior' ? `${sweep} 6s linear infinite` : 'none',
              '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
            }}
          />
        )}
        {unlocked && (
          <Box
            aria-hidden
            sx={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
              background: 'radial-gradient(circle at var(--mx) var(--my), rgba(255,255,255,.35), transparent 45%)',
              mixBlendMode: 'overlay',
            }}
          />
        )}
      </Box>

      {!unlocked && (
        // замок — капсулой в пустом поле между названием и «Сотрудник», чтобы не закрывать логотип
        <Box
          sx={{
            position: 'absolute',
            top: `${178 * k}px`,
            left: '50%',
            transform: 'translate(-50%, -50%)',
            display: 'flex',
            alignItems: 'center',
            gap: `${4 * k}px`,
            px: `${showLeft && left > 0 ? 9 * k : 7 * k}px`,
            py: `${5 * k}px`,
            borderRadius: 99,
            whiteSpace: 'nowrap',
            color: '#e4e4e7',
            backgroundColor: 'rgba(10,10,11,.78)',
            boxShadow: '0 0 0 1px rgba(255,255,255,.12)',
          }}
        >
          <LockIcon sx={{ fontSize: 15 * k }} />
          {showLeft && left > 0 && (
            <Typography component="span" sx={{ fontSize: 10.5 * k, fontWeight: 700, lineHeight: 1 }}>
              ещё {left} {plural(left, ['вопрос', 'вопроса', 'вопросов'])}
            </Typography>
          )}
        </Box>
      )}
    </Box>
  );
};
