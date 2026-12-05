/**
 * Пробное интервью: закреплённая полоса с таймером, карточка результата на «Итоге» и заглушка «Итога» во время
 * интервью. Логика и хуки (`useInterview`, `useInterviewHidden`, `IV_MIN`) — в `useInterview.ts`.
 */
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Box, Button, Stack, Typography } from '@mui/material';
import { CheckRounded, CloseRounded, MicRounded } from '@mui/icons-material';
import { fonts, radius, useTokens } from '../../theme/tokens';
import { mmss } from './format';
import { GroupTitle, LabCard, Muted, StepHead, T } from './kit';
import { useLab } from './useLab';
import { IV_LATE_MS, useInterview } from './useInterview';

const Bar = ({ until }: { until: number }) => {
  const { st, step } = useLab();
  const { finish } = useInterview();
  const { c, shadow } = useTokens();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const left = until - now;
  const late = left <= IV_LATE_MS;
  const over = left <= 0;
  const clock = over ? 'время вышло' : mmss(left);
  return (
    <Box
      role="timer"
      aria-label={`Пробное интервью: ${over ? 'время вышло' : `осталось ${clock}`}`}
      data-late={late || undefined}
      sx={{
        position: 'fixed',
        zIndex: 1200,
        bottom: { xs: 12, sm: 16 },
        right: { xs: 12, sm: 16 },
        left: { xs: 12, sm: 'auto' },
        maxWidth: { sm: 'calc(100vw - 32px)' },
        display: 'flex',
        alignItems: 'center',
        gap: { xs: 1, sm: 1.5 },
        py: 0.75,
        pl: 0.75,
        pr: 0.75,
        borderRadius: `${radius.pill}px`,
        bgcolor: c.surface,
        backgroundImage: late ? `linear-gradient(${c.dangerSoft}, ${c.dangerSoft})` : 'none',
        border: `1px solid ${late ? c.danger : c.accentBorder}`,
        boxShadow: shadow.lg,
        transition: 'border-color .3s, background-image .3s',
      }}
    >
      <Box
        aria-hidden
        sx={{
          position: 'relative',
          flex: '0 0 auto',
          width: 34,
          height: 34,
          borderRadius: '50%',
          display: 'grid',
          placeItems: 'center',
          bgcolor: late ? c.danger : c.accent,
          color: late ? '#fff' : c.onAccent,
          // «идёт запись»: мягкая пульсация, без неё при prefers-reduced-motion
          '&::after': {
            content: '""',
            position: 'absolute',
            inset: -3,
            borderRadius: '50%',
            border: `2px solid ${late ? c.danger : c.accent}`,
            opacity: 0,
            animation: 'ivPulse 2s ease-out infinite',
          },
          '@keyframes ivPulse': {
            '0%': { opacity: 0.6, transform: 'scale(.9)' },
            '100%': { opacity: 0, transform: 'scale(1.35)' },
          },
          '@media (prefers-reduced-motion: reduce)': { '&::after': { animation: 'none' } },
        }}
      >
        <MicRounded sx={{ fontSize: 19 }} />
      </Box>
      <Typography
        sx={{
          display: { xs: 'none', md: 'block' },
          fontSize: '0.8rem',
          fontWeight: 600,
          color: c.textMuted,
          whiteSpace: 'nowrap',
        }}
      >
        Пробное интервью
      </Typography>
      <Typography
        component="b"
        sx={{
          fontFamily: fonts.mono,
          fontWeight: 700,
          fontSize: over ? '0.95rem' : '1.1rem',
          fontVariantNumeric: 'tabular-nums',
          minWidth: 56,
          textAlign: 'center',
          whiteSpace: 'nowrap',
          color: late ? c.danger : c.text,
        }}
      >
        {clock}
      </Typography>
      <Typography
        sx={{
          flex: 1,
          minWidth: 0,
          display: { xs: 'none', sm: 'block' },
          fontSize: '0.8rem',
          color: c.textMuted,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          maxWidth: 320,
        }}
      >
        шаг {st.step + 1}: {step.title}
        {step.tag ? `, ${step.tag}` : ''}
      </Typography>
      <Box sx={{ flex: { xs: 1, sm: '0 0 auto' } }} />
      <Button
        size="small"
        variant={late ? 'contained' : 'outlined'}
        color={late ? 'error' : 'primary'}
        onClick={() => void finish()}
        sx={{ borderRadius: `${radius.pill}px`, flex: '0 0 auto' }}
      >
        Закончить
      </Button>
    </Box>
  );
};

/**
 * Закреплённая полоса пробного интервью (снизу справа, на телефоне во всю ширину): таймер мм:сс, текущий шаг,
 * красная за 5 минут до конца, «время вышло» после, кнопка «Закончить». Пока интервью не идёт — ничего не рисует,
 * и таймер не тикает. Полоса перекрывает низ страницы: каркасу стоит оставить снизу отступ ~72px во время интервью.
 */
export const InterviewBar = () => {
  const { st } = useLab();
  // key: новое интервью — новый таймер со свежим «сейчас»
  return st.interview ? <Bar key={st.interview.start} until={st.interview.until} /> : null;
};

const Mark = ({ ok, children }: { ok: boolean; children: ReactNode }) => {
  const { c } = useTokens();
  return (
    <Box
      component="li"
      sx={{
        display: 'flex',
        gap: 0.75,
        alignItems: 'flex-start',
        py: 0.35,
        color: ok ? c.text : c.danger,
      }}
    >
      {ok ? (
        <CheckRounded aria-label="выполнено" sx={{ fontSize: 17, mt: '2px', color: c.success }} />
      ) : (
        <CloseRounded aria-label="не выполнено" sx={{ fontSize: 17, mt: '2px', color: c.danger }} />
      )}
      <span>{children}</span>
    </Box>
  );
};

const Stat = ({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: ReactNode;
  sub: string;
  tone?: 'ok' | 'bad';
}) => {
  const { c } = useTokens();
  return (
    <Box
      sx={{
        p: 1.5,
        border: `1px solid ${c.border}`,
        borderRadius: `${radius.md}px`,
        bgcolor: c.surface2,
        minWidth: 0,
      }}
    >
      <Typography
        sx={{
          fontSize: '0.7rem',
          fontWeight: 700,
          letterSpacing: '0.06em',
          textTransform: 'uppercase',
          color: c.textSubtle,
          overflowWrap: 'anywhere',
        }}
      >
        {label}
      </Typography>
      <Typography
        sx={{
          fontSize: '1.4rem',
          fontWeight: 700,
          fontVariantNumeric: 'tabular-nums',
          lineHeight: 1.3,
          color: tone === 'ok' ? c.success : tone === 'bad' ? c.danger : c.text,
        }}
      >
        {value}
      </Typography>
      <Typography sx={{ fontSize: '0.78rem', color: c.textMuted }}>{sub}</Typography>
    </Box>
  );
};

/** Результат пробного интервью над «Итогом» (перенос `ivResultHtml`), кнопка «Убрать» стирает его. */
export const IvResultCard = () => {
  const { st, setSt, bk } = useLab();
  const { c } = useTokens();
  const R = st.ivResult;
  if (!R) return null;
  const done = (list: { ok: boolean }[]) => `${list.filter((x) => x.ok).length} из ${list.length}`;
  const over = R.ms > R.limit * 60000;
  return (
    <LabCard tone="accent" sx={{ mb: 2 }} id="iv-result">
      <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1.5}>
        <Stack direction="row" alignItems="center" spacing={1} sx={{ minWidth: 0 }}>
          <Box
            aria-hidden
            sx={{
              width: 30,
              height: 30,
              flex: '0 0 auto',
              borderRadius: '50%',
              display: 'grid',
              placeItems: 'center',
              bgcolor: c.accentSoft,
              color: c.accent,
            }}
          >
            <MicRounded sx={{ fontSize: 18 }} />
          </Box>
          <Typography component="h3" sx={{ fontSize: '1.05rem', fontWeight: 700 }}>
            Результат пробного интервью
          </Typography>
        </Stack>
        <Button
          size="small"
          color="inherit"
          onClick={() => setSt((s) => ({ ...s, ivResult: null }))}
          sx={{ color: c.textMuted, flex: '0 0 auto' }}
        >
          Убрать
        </Button>
      </Stack>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 150px), 1fr))',
          gap: 1.25,
          my: 2,
        }}
      >
        <Stat
          label="Время"
          value={mmss(R.ms)}
          sub={`из ${R.limit}:00${over ? ', не уложился' : ''}`}
          tone={over ? 'bad' : 'ok'}
        />
        <Stat label="Требования" value={`${R.req.ok} из ${R.req.total}`} sub="отмечено верно" />
        {R.goals.map((g) => (
          <Stat key={g.title} label={g.title} value={done(g.list)} sub="целей схемы" />
        ))}
        <Stat label="Решения" value={done(R.probs)} sub={`совпали с ${bk('книгой', 'типовыми')}`} />
      </Box>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))',
          columnGap: 3,
          rowGap: 1,
        }}
      >
        {R.goals.map((g) => (
          <Box key={g.title}>
            <GroupTitle first>{g.title}: цели</GroupTitle>
            <Box
              component="ul"
              sx={{ listStyle: 'none', m: 0, p: 0, fontSize: '0.875rem', lineHeight: 1.5 }}
            >
              {g.list.map((x) => (
                <Mark key={x.text} ok={x.ok}>
                  {T(x.text)}
                </Mark>
              ))}
            </Box>
          </Box>
        ))}
        <Box>
          <GroupTitle first>Решения углубления</GroupTitle>
          <Box
            component="ul"
            sx={{ listStyle: 'none', m: 0, p: 0, fontSize: '0.875rem', lineHeight: 1.5 }}
          >
            {R.probs.map((x) => (
              <Mark key={x.title} ok={x.ok}>
                {T(x.title)}
              </Mark>
            ))}
          </Box>
        </Box>
      </Box>
      <Muted small sx={{ mt: 1.5 }}>
        Эталон, проверка схемы и пояснения к решениям снова открыты: вернись на карту и сравни свою
        схему с эталоном.
      </Muted>
    </LabCard>
  );
};

/** «Итог» во время интервью (перенос `ivLockedHtml`): он пересказывает решение целиком, поэтому закрыт. */
export const IvLocked = () => {
  const { bk } = useLab();
  const { finish } = useInterview();
  return (
    <>
      <StepHead intro="Итог пересказывает решение целиком, поэтому во время пробного интервью он закрыт." />
      <LabCard>
        <Typography sx={{ lineHeight: 1.6, maxWidth: 720 }}>
          Когда закончишь, здесь появится результат: сколько времени ушло, какие цели схемы
          выполнены и какие решения совпали с {bk('книгой', 'типовыми')}. После этого откроются
          эталон и все подсказки.
        </Typography>
        <Button variant="contained" onClick={() => void finish()} sx={{ mt: 2 }}>
          Закончить интервью
        </Button>
      </LabCard>
    </>
  );
};
