import { Box, ButtonBase, Stack, Typography } from '@mui/material';
import { useAuth } from '../../context/auth-context';
import { radius } from '../../theme/tokens';
import type { Badge } from './achievements';
import { RoundStamp, VisaStamp } from './InkStamp';
import { PAPER, mrzLine, paperPattern, roadmapInk, stampTilt } from './passport';

interface PassportBookProps {
  slug: string;
  title: string;
  badges: Badge[];
  /** Компактный вид для профиля: одна страница, штампы меньше. */
  dense?: boolean;
  /** Клик по штампу шага открывает этот шаг на карте. */
  onSelectStep?: (stepId: string) => void;
}

const serif = "Georgia, 'Times New Roman', serif";

/**
 * Паспорт разработчика по роадмапу: разворот с кремовой бумагой. Слева — штампы за шаги маршрута
 * (пока шаг не пройден — пунктирное место под штамп), справа — штамп «Экватор» и визы рангов.
 */
export const PassportBook = ({ slug, title, badges, dense = false, onSelectStep }: PassportBookProps) => {
  const { user } = useAuth();
  const { ink } = roadmapInk(slug);
  const steps = badges.filter((b) => b.stamp?.kind === 'step');
  const visas = badges.filter((b) => b.stamp?.kind === 'visa');
  const equator = badges.find((b) => b.stamp?.kind === 'equator') ?? null;
  const stamped = steps.filter((b) => b.unlocked).length;
  const holder = [user?.first_name, user?.last_name].filter(Boolean).join(' ') || 'Кандидат';
  const stampSize = dense ? 72 : 92;
  const visaWidth = dense ? 176 : 216;
  const twoPages = !dense;

  const pageLabel = (text: string) => (
    <Typography sx={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '.22em', color: ink, opacity: 0.7 }}>{text}</Typography>
  );

  return (
    <Box
      sx={{
        position: 'relative',
        display: 'grid',
        gridTemplateColumns: twoPages ? { xs: 'minmax(0, 1fr)', md: 'minmax(0, 1.55fr) minmax(0, 1fr)' } : 'minmax(0, 1fr)',
        borderRadius: `${radius.lg}px`,
        overflow: 'hidden',
        color: ink,
        backgroundColor: PAPER,
        backgroundImage: paperPattern(ink),
        boxShadow: '0 1px 0 rgba(255,255,255,.6) inset, 0 12px 32px rgba(0,0,0,.35)',
        border: `1px solid color-mix(in srgb, ${ink} 22%, transparent)`,
      }}
    >
      {/* страница со штампами шагов */}
      <Box
        sx={{
          p: dense ? 2 : { xs: 2, sm: 3 },
          minWidth: 0,
          display: 'flex',
          flexDirection: 'column',
          boxShadow: twoPages ? { md: 'inset -22px 0 26px -22px rgba(0,0,0,.35)' } : 'none',
        }}
      >
        <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={2}>
          <Box sx={{ minWidth: 0 }}>
            {pageLabel('ПАСПОРТ РАЗРАБОТЧИКА')}
            <Typography sx={{ mt: 0.5, fontFamily: serif, fontSize: dense ? 20 : 26, fontWeight: 700, lineHeight: 1.1, color: '#1c1917', overflowWrap: 'anywhere' }}>
              {title}
            </Typography>
            <Typography sx={{ mt: 0.5, fontSize: 12, color: '#57534e' }}>Владелец: {holder}</Typography>
          </Box>
          <Box sx={{ textAlign: 'right', flexShrink: 0 }}>
            <Typography sx={{ fontFamily: serif, fontSize: dense ? 22 : 28, fontWeight: 700, lineHeight: 1, color: ink, fontVariantNumeric: 'tabular-nums' }}>
              {stamped}/{steps.length}
            </Typography>
            <Typography sx={{ fontSize: 11, color: '#57534e' }}>штампов</Typography>
          </Box>
        </Stack>

        <Box
          role="list"
          aria-label={`Штампы шагов: ${stamped} из ${steps.length}`}
          sx={{
            mt: 2,
            display: 'grid',
            gap: dense ? 1 : 1.5,
            gridTemplateColumns: { xs: 'repeat(3, minmax(0, 1fr))', sm: 'repeat(5, minmax(0, 1fr))' },
          }}
        >
          {steps.map((badge) => {
            const stamp = badge.stamp!;
            const tilt = stampTilt(badge.id);
            const content = (
              <>
                <Box sx={{ height: stampSize, display: 'grid', placeItems: 'center' }}>
                  <RoundStamp
                    ink={ink}
                    mark={stamp.mark}
                    ring={`${title.toUpperCase()} · ШАГ ${stamp.mark} · ${title.toUpperCase()} · ШАГ ${stamp.mark} ·`}
                    unlocked={badge.unlocked}
                    size={stampSize}
                    rotate={tilt.rotate}
                    sx={{ translate: badge.unlocked ? `${tilt.dx}px ${tilt.dy}px` : undefined }}
                  />
                </Box>
                <Typography
                  sx={{
                    mt: 0.75,
                    fontSize: 11,
                    lineHeight: 1.25,
                    textAlign: 'center',
                    color: badge.unlocked ? '#292524' : '#78716c',
                    fontWeight: badge.unlocked ? 600 : 400,
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                    overflowWrap: 'anywhere',
                  }}
                >
                  {stamp.caption}
                </Typography>
                {!badge.unlocked && badge.progress > 0 && (
                  <Typography sx={{ fontSize: 10.5, color: ink, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                    {badge.progress}/{badge.target}
                  </Typography>
                )}
              </>
            );
            const label = `${badge.title}: ${badge.unlocked ? 'штамп получен' : `${badge.progress} из ${badge.target}`}`;
            return onSelectStep && stamp.stepId ? (
              <ButtonBase
                key={badge.id}
                role="listitem"
                aria-label={`${label}. Открыть шаг`}
                onClick={() => onSelectStep(stamp.stepId!)}
                sx={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  p: 0.75,
                  borderRadius: `${radius.md}px`,
                  transition: 'background-color .15s ease',
                  '&:hover': { backgroundColor: `color-mix(in srgb, ${ink} 7%, transparent)` },
                  '&:focus-visible': { outline: `2px solid ${ink}`, outlineOffset: 2 },
                }}
              >
                {content}
              </ButtonBase>
            ) : (
              <Box key={badge.id} role="listitem" aria-label={label} sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', p: 0.75 }}>
                {content}
              </Box>
            );
          })}
        </Box>

        <Typography
          aria-hidden
          sx={{
            mt: 'auto',
            pt: 2,
            fontFamily: 'ui-monospace, Menlo, monospace',
            fontSize: dense ? 10 : 11.5,
            letterSpacing: '.18em',
            color: '#44403c',
            opacity: 0.55,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
          }}
        >
          {mrzLine(slug, stamped, steps.length)}
        </Typography>
      </Box>

      {/* страница с визами */}
      <Box
        sx={{
          position: 'relative',
          p: dense ? 2 : { xs: 2, sm: 3 },
          minWidth: 0,
          borderTop: twoPages ? { xs: `1px dashed color-mix(in srgb, ${ink} 30%, transparent)`, md: 'none' } : `1px dashed color-mix(in srgb, ${ink} 30%, transparent)`,
          boxShadow: twoPages ? { md: 'inset 22px 0 26px -22px rgba(0,0,0,.35)' } : 'none',
        }}
      >
        <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
          <Box>
            {pageLabel('ВИЗЫ · РАНГИ')}
            <Typography sx={{ mt: 0.5, fontSize: 12, color: '#57534e', maxWidth: 220 }}>
              {visas.filter((v) => v.unlocked).length} из {visas.length} · закрывайте вопросы по сложности
            </Typography>
          </Box>
          {equator && (
            <Box
              role="img"
              aria-label={`Экватор: ${equator.unlocked ? 'штамп получен' : `${equator.progress} из ${equator.target}`}`}
              sx={{ mt: -0.5, mr: -0.5, textAlign: 'center' }}
            >
              <RoundStamp
                ink={ink}
                mark="½"
                ring="ЭКВАТОР · ПОЛОВИНА ПУТИ · ЭКВАТОР · ПОЛОВИНА ПУТИ ·"
                label="ЭКВАТОР"
                unlocked={equator.unlocked}
                size={dense ? 64 : 80}
                rotate={stampTilt(equator.id).rotate}
              />
            </Box>
          )}
        </Stack>
        <Stack
          role="list"
          aria-label="Визы рангов"
          spacing={dense ? 1.25 : 1.75}
          direction={dense ? { xs: 'column', sm: 'row' } : 'column'}
          alignItems={dense ? { xs: 'flex-start', sm: 'center' } : 'flex-start'}
          sx={{ mt: dense ? 1.5 : 2, flexWrap: 'wrap', rowGap: 1.25 }}
        >
          {visas.map((badge, i) => {
            const tilt = stampTilt(badge.id);
            return (
              <Box
                key={badge.id}
                role="listitem"
                aria-label={`Виза «${badge.title}»: ${badge.unlocked ? 'получена' : `${badge.progress} из ${badge.target}`}`}
                sx={{ ml: dense ? 0 : { xs: 0, sm: [0, 3, 1][i % 3] } }}
              >
                <VisaStamp
                  tier={badge.tier as 'bronze' | 'silver' | 'gold'}
                  title={badge.title}
                  roadmapTitle={title}
                  unlocked={badge.unlocked}
                  progress={badge.progress}
                  target={badge.target}
                  width={visaWidth}
                  rotate={tilt.rotate / 2}
                />
              </Box>
            );
          })}
        </Stack>
      </Box>
    </Box>
  );
};
