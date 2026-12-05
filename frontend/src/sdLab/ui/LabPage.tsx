/**
 * Каркас главы: шапка с задачей и прогрессом, степпер шагов, текущий шаг, пейджер, тосты, подтверждения
 * и полоса пробного интервью. Состояние и пересчёт — в LabProvider.
 */
import { useCallback, useRef, useState } from 'react';
import { Box, Button, ButtonBase, Snackbar, Stack, Typography } from '@mui/material';
import { ArrowBack, ArrowForward, Check, MicNone, StopCircleOutlined } from '@mui/icons-material';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { layout, radius, useTokens } from '../../theme/tokens';
import { InterviewBar } from './interview';
import { T } from './kit';
import { LabProvider } from './LabContext';
import { useLab } from './useLab';
import type { AskOptions } from './useLab';
import type { UiLab } from './labTypes';
import { MapStep } from './map/MapStep';
import { ApiStep } from './steps/ApiStep';
import { EstStep } from './steps/EstStep';
import { ReqStep } from './steps/ReqStep';
import { labCssVars } from './steps/helpers';
import { SumStep } from './steps/SumStep';
import { IV_MIN, useInterview } from './useInterview';

const STEPS = { req: ReqStep, est: EstStep, api: ApiStep, map: MapStep, sum: SumStep } as const;

const Ring = ({ p, size = 44 }: { p: number; size?: number }) => {
  const { c } = useTokens();
  const R = size / 2 - 4,
    L = 2 * Math.PI * R;
  return (
    <svg width={size} height={size} aria-hidden style={{ flex: '0 0 auto' }}>
      <circle cx={size / 2} cy={size / 2} r={R} fill="none" stroke={c.surface2} strokeWidth={5} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={R}
        fill="none"
        stroke={p >= 1 ? c.success : c.accent}
        strokeWidth={5}
        strokeLinecap="round"
        strokeDasharray={`${L * p} ${L}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ transition: 'stroke-dasharray .4s' }}
      />
    </svg>
  );
};

const Hero = () => {
  const { L, st, step, stepDone, bookTitle } = useLab();
  const { c } = useTokens();
  const iv = useInterview();
  const done = L.steps.filter(stepDone).length;
  return (
    <Box
      component="header"
      sx={{
        position: 'relative',
        overflow: 'hidden',
        p: { xs: 2.25, md: 3 },
        mb: 2,
        borderRadius: `${radius.xl}px`,
        border: `1px solid ${c.border}`,
        bgcolor: c.surface,
        backgroundImage: `radial-gradient(600px 220px at 100% 0%, ${c.heroGlow}, transparent 70%)`,
        display: 'grid',
        gap: 2.5,
        gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1fr) 280px' },
      }}
    >
      <Box sx={{ minWidth: 0 }}>
        <Typography
          sx={{
            fontSize: '0.75rem',
            fontWeight: 700,
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
            color: c.accent,
          }}
        >
          Глава {L.n} · {bookTitle}
        </Typography>
        <Typography
          component="h1"
          sx={{
            fontSize: { xs: '1.6rem', md: '2.1rem' },
            fontWeight: 750,
            letterSpacing: '-0.02em',
            lineHeight: 1.15,
            mt: 0.5,
          }}
        >
          {L.title}
        </Typography>
        {L.subtitle && <Typography sx={{ color: c.textMuted, mt: 0.25 }}>{L.subtitle}</Typography>}
        <Typography sx={{ mt: 1.5, color: c.textMuted, lineHeight: 1.65, maxWidth: 760 }}>
          {T(L.intro)}
        </Typography>
      </Box>
      <Box
        sx={{
          p: 1.75,
          borderRadius: `${radius.lg}px`,
          bgcolor: c.surface2,
          border: `1px solid ${c.border}`,
          alignSelf: 'start',
        }}
      >
        <Stack direction="row" spacing={1.5} alignItems="center">
          <Ring p={done / L.steps.length} />
          <Box>
            <Typography sx={{ fontWeight: 700 }}>
              Пройдено {done} из {L.steps.length}
            </Typography>
            <Typography sx={{ fontSize: '0.8rem', color: c.textMuted }}>
              Сейчас: шаг {st.step + 1}, {step.title.toLowerCase()}
            </Typography>
          </Box>
        </Stack>
        <Button
          fullWidth
          variant={iv.active ? 'contained' : 'outlined'}
          color={iv.active ? 'error' : 'primary'}
          disableElevation
          startIcon={iv.active ? <StopCircleOutlined /> : <MicNone />}
          onClick={() => void (iv.active ? iv.finish() : iv.start())}
          sx={{ mt: 1.5 }}
          title={`Таймер на ${IV_MIN} минут, пустая карта, подсказки и эталон скрыты`}
        >
          {iv.active ? 'Закончить интервью' : `Пробное интервью · ${IV_MIN} мин`}
        </Button>
      </Box>
    </Box>
  );
};

const Stepper = () => {
  const { L, st, go, stepDone } = useLab();
  const { c } = useTokens();
  return (
    <Box
      component="nav"
      aria-label="Шаги проектирования"
      sx={{
        position: 'sticky',
        top: layout.headerHeight,
        zIndex: 20,
        mx: { xs: -2, md: 0 },
        px: { xs: 2, md: 0.75 },
        py: 0.75,
        mb: 2.5,
        bgcolor: `color-mix(in srgb, ${c.bg} 88%, transparent)`,
        backdropFilter: 'blur(10px)',
        borderBottom: { xs: `1px solid ${c.border}`, md: 0 },
        borderRadius: { md: `${radius.lg}px` },
        border: { md: `1px solid ${c.border}` },
      }}
    >
      <Stack
        direction="row"
        spacing={0.5}
        sx={{
          overflowX: 'auto',
          scrollbarWidth: 'none',
          '&::-webkit-scrollbar': { display: 'none' },
        }}
      >
        {L.steps.map((s, i) => {
          const cur = i === st.step,
            done = !cur && stepDone(s);
          return (
            <ButtonBase
              key={s.id}
              onClick={() => go(i)}
              aria-current={cur ? 'step' : undefined}
              sx={{
                flex: '1 0 auto',
                justifyContent: 'flex-start',
                gap: 1,
                px: 1.25,
                py: 0.75,
                borderRadius: `${radius.md}px`,
                textAlign: 'left',
                bgcolor: cur ? c.accentSoft : 'transparent',
                '&:hover': { bgcolor: cur ? c.accentSoft : c.surfaceHover },
                '&.Mui-focusVisible': { outline: `2px solid ${c.accent}` },
              }}
            >
              <Box
                sx={{
                  width: 24,
                  height: 24,
                  flex: '0 0 auto',
                  borderRadius: '50%',
                  display: 'grid',
                  placeItems: 'center',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  bgcolor: cur ? c.accent : done ? c.successSoft : c.surface2,
                  color: cur ? c.onAccent : done ? c.success : c.textMuted,
                }}
              >
                {done ? <Check sx={{ fontSize: 15 }} /> : i + 1}
              </Box>
              <Box sx={{ minWidth: 0 }}>
                <Typography
                  sx={{
                    fontSize: '0.82rem',
                    fontWeight: cur ? 700 : 600,
                    color: cur ? c.text : c.textMuted,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {s.title}
                </Typography>
                {s.sub && (
                  <Typography
                    sx={{
                      fontSize: '0.7rem',
                      color: c.textSubtle,
                      whiteSpace: 'nowrap',
                      display: { xs: 'none', lg: 'block' },
                    }}
                  >
                    {s.sub}
                  </Typography>
                )}
              </Box>
            </ButtonBase>
          );
        })}
      </Stack>
    </Box>
  );
};

const Pager = () => {
  const { L, st, go } = useLab();
  const prev = L.steps[st.step - 1],
    next = L.steps[st.step + 1];
  return (
    <Stack
      direction="row"
      justifyContent="space-between"
      spacing={1}
      sx={{ mt: 4, pt: 2.5, borderTop: (t) => `1px solid ${t.palette.divider}` }}
    >
      {prev ? (
        <Button variant="outlined" startIcon={<ArrowBack />} onClick={() => go(st.step - 1)}>
          {prev.title}
        </Button>
      ) : (
        <span />
      )}
      {next && (
        <Button
          variant="contained"
          disableElevation
          endIcon={<ArrowForward />}
          onClick={() => go(st.step + 1)}
        >
          {next.title}
        </Button>
      )}
    </Stack>
  );
};

const Body = () => {
  const { step, st } = useLab();
  const { mode } = useTokens();
  const Step = STEPS[step.kind];
  return (
    <Box sx={{ pb: st.interview ? 10 : 0, ...labCssVars(mode) }}>
      <Hero />
      <Stepper />
      {/* key: шаг монтируется заново, его внутреннее состояние (вкладки, выделение) не перетекает */}
      <Step key={step.id} />
      <Pager />
      <InterviewBar />
    </Box>
  );
};

export const LabPage = ({
  L,
  book,
  onSave,
}: {
  L: UiLab;
  book: { title: string; own?: boolean };
  onSave?: (s: Record<string, unknown>) => void;
}) => {
  const [toastText, setToast] = useState<{ text: string; k: number } | null>(null);
  const [dlg, setDlg] = useState<(AskOptions & { resolve: (v: boolean) => void }) | null>(null);
  const k = useRef(0);
  const toast = useCallback((text: string) => setToast({ text, k: ++k.current }), []);
  const ask = useCallback(
    (o: AskOptions) => new Promise<boolean>((resolve) => setDlg({ ...o, resolve })),
    [],
  );
  const close = (v: boolean) => {
    dlg?.resolve(v);
    setDlg(null);
  };
  return (
    <LabProvider L={L} book={book} onSave={onSave} toast={toast} ask={ask}>
      <Body />
      <Snackbar
        key={toastText?.k}
        open={!!toastText}
        onClose={(_e, reason) => reason !== 'clickaway' && setToast(null)}
        autoHideDuration={5200}
        message={toastText ? T(toastText.text) : ''}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        slotProps={{ content: { sx: { maxWidth: 640, fontSize: '0.86rem', lineHeight: 1.5 } } }}
      />
      <ConfirmDialog
        open={!!dlg}
        title={dlg?.title || ''}
        description={dlg?.text}
        confirmText={dlg?.ok || 'Да'}
        danger={dlg?.danger}
        onConfirm={() => close(true)}
        onClose={() => close(false)}
      />
    </LabProvider>
  );
};
