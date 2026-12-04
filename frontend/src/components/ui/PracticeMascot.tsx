import { type MutableRefObject, useEffect, useId, useRef, useState } from 'react';
import { Box, Button, ClickAwayListener, Dialog, DialogContent, DialogTitle, Grow, IconButton, Popper, Stack, Typography } from '@mui/material';
import { ArrowForward, Close, Loop } from '@mui/icons-material';
import { Link as RouterLink, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/auth-context';
import { useTokens } from '../../theme/tokens';
import { bitMove, useBitHosted, useBitPose, useBitVoice } from './bitVoice';
import type { BitTone } from './bitVoice';
import { BitAvatar } from './BitAvatar';
import { useBitSenses } from './bitSenses';

type TipSet = [string, string];

const tips = {
  home: [
    'Начните с одного вопроса. Сформулируйте ответ своими словами и только потом откройте разбор.',
    'Если сложно выбрать тему, возьмите ту, которую давно не повторяли. Одного вопроса достаточно, чтобы начать.',
  ],
  questions: [
    'Выберите одну тему и ответьте на вопрос вслух. Так легче заметить, где в объяснении не хватает связки.',
    'Застряли? Придумайте самый маленький пример и разберите его вручную.',
  ],
  question: [
    'Перед разбором попробуйте дать короткий ответ: что происходит, почему и на каком примере это видно.',
    'После разбора закройте ответ и перескажите суть. Один честный повтор полезнее нескольких быстрых просмотров.',
  ],
  companies: [
    'Откройте компанию, которая вам интересна. Сначала попробуйте ответить на один вопрос без подсказок.',
    'Вопросы компаний помогают познакомиться с форматом. Отмечайте темы, которые хочется повторить отдельно.',
  ],
  interview: [
    'Объясняйте ход мысли вслух. Если не знаете ответ сразу, начните с того, что уже понятно.',
    'Назовите одно допущение и проверьте его на примере. Это даст вам следующую точку опоры.',
  ],
  roadmap: [
    'Откройте текущий шаг и возьмите первый незавершённый вопрос. Остальные подождут.',
    'Если тема уже знакома, проверьте её одним вопросом. Если вспоминается тяжело, останьтесь на этом шаге.',
  ],
  favorites: [
    'Сохранил вопрос «Что такое кэш?». Если забуду, знаю, где искать.',
    'Вернитесь к сохранённому вопросу и попробуйте ответить без подсказки.',
  ],
  account: [
    'Войдите в аккаунт, чтобы сохранять прогресс. На главной можно попробовать демовопрос без входа.',
    'После входа начните с одной темы и одного вопроса. Маленький шаг тоже считается.',
  ],
} satisfies Record<string, TipSet>;

function getSection(pathname: string) {
  if (pathname.startsWith('/questions/')) return 'question';
  if (pathname === '/questions') return 'questions';
  if (pathname === '/favorites') return 'favorites';
  if (pathname.includes('/interview/')) return 'interview';
  if (pathname.startsWith('/companies')) return 'companies';
  if (pathname.startsWith('/roadmap')) return 'roadmap';
  if (['/login', '/register', '/forgot-password'].includes(pathname)) return 'account';
  return 'home';
}

/** Реплика моложе этого — ответ на текущий клик, «клик мимо» её не закрывает. */
const CLICK_REPLY_MS = 400;

const comments = [
  'Компилирую улыбку',
  'Нашёл баг в кофе',
  'Бип. Всё получится',
  'Код сам себя не прочтёт',
];

const MascotPanel = ({ pathname, selfRef }: { pathname: string; selfRef: MutableRefObject<HTMLElement | null> }) => {
  const titleId = useId();
  const { isAuthenticated } = useAuth();
  const { c, shadow } = useTokens();
  const [open, setOpen] = useState(false);
  const [alternate, setAlternate] = useState(false);
  const [commentIndex, setCommentIndex] = useState(0);
  const section = getSection(pathname);
  // Реплики (bitSay) показываются облачком под Битом; сказанное до перехода на страницу не повторяем.
  const voice = useBitVoice();
  const [seenId] = useState(() => voice?.id ?? 0);
  const [hiddenId, setHiddenId] = useState(0);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [arrow, setArrow] = useState<HTMLElement | null>(null);
  // Когда на странице есть ведущий (BitHost), реплики показывает он, а не облачко в шапке.
  const hosted = useBitHosted();
  const { mood } = useBitPose();
  const fresh = voice && voice.id > seenId && voice.id > hiddenId ? voice : null;
  const said = fresh && !open && !hosted ? fresh : null;
  useEffect(() => {
    if (!voice) return;
    const timer = window.setTimeout(() => setHiddenId(voice.id), 6500);
    return () => window.clearTimeout(timer);
  }, [voice]);
  const toneColor: Record<BitTone, string> = { calm: c.accent, cheer: c.success, fire: c.danger, focus: c.warning };

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') setCommentIndex((index) => (index + 1) % comments.length);
    }, 10000);
    return () => window.clearInterval(timer);
  }, []);

  const comment = mood === 'sleeping' ? 'Сплю… тапни, если что' : mood === 'thinking' ? 'Думаю…' : mood === 'listening' ? 'Слушаю…' : comments[commentIndex];
  const keepPracticing = section === 'questions' || section === 'roadmap' || section === 'interview';
  const to = section === 'account' ? '/' : isAuthenticated ? '/questions' : '/register';
  const action = section === 'account' ? 'К демовопросу' : isAuthenticated ? 'К вопросам' : 'Начать подготовку';

  return (
    <>
      <Button
        ref={(el: HTMLButtonElement | null) => {
          setAnchor(el);
          selfRef.current = el;
        }}
        onPointerEnter={() => bitMove('perk')}
        aria-label="Открыть подсказку Бита"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        sx={{
          justifyContent: 'flex-start', textAlign: 'left', textTransform: 'none',
          minWidth: 0, minHeight: 44, gap: 0.75, p: { xs: '2px 6px', lg: '2px 10px 2px 6px' },
          color: c.text, bgcolor: c.accentSoft, border: `1px solid ${c.accentBorder}`,
          borderRadius: '14px', boxShadow: shadow.sm,
          '&:hover': { bgcolor: c.surfaceHover, borderColor: c.accent },
          '&.Mui-focusVisible': { outline: `2px solid ${c.accent}`, outlineOffset: 3 },
        }}
      >
        <BitAvatar />
        <Box component="span" sx={{ display: 'grid', minWidth: 0 }}>
          <Typography component="span" sx={{ fontWeight: 750, fontSize: '0.8rem', lineHeight: 1.15 }}>Бит</Typography>
          <Typography
            component="span"
            aria-hidden
            sx={{ display: { xs: 'none', lg: 'block' }, width: 132, fontSize: '0.71rem', color: c.textMuted, overflow: 'hidden', textOverflow: 'ellipsis' }}
          >
            {said ? said.text : hosted && fresh ? fresh.text : comment}
          </Typography>
        </Box>
      </Button>
      <Box component="span" role="status" aria-live="polite" sx={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>
        {said ? `Бит: ${said.text}` : ''}
      </Box>
      <Popper open={Boolean(said) && Boolean(anchor)} anchorEl={anchor} placement="bottom-end" transition sx={{ zIndex: (t) => t.zIndex.appBar + 1 }}
        modifiers={[
          { name: 'offset', options: { offset: [0, 10] } },
          { name: 'preventOverflow', options: { padding: 8 } },
          // хвостик всегда указывает на Бита, даже если облачко прижато к краю экрана
          { name: 'arrow', enabled: Boolean(arrow), options: { element: arrow, padding: 14 } },
        ]}
      >
        {({ TransitionProps }) => (
          <Grow {...TransitionProps} style={{ transformOrigin: 'top right' }} timeout={220}>
            <Box>
              {/* клик мимо закрывает облачко, но не реплику, которую Бит сказал в ответ на этот же клик */}
              <ClickAwayListener onClickAway={() => voice && Date.now() - voice.at > CLICK_REPLY_MS && setHiddenId(voice.id)}>
                <Box
                  onClick={() => voice && setHiddenId(voice.id)}
                  sx={{
                    position: 'relative',
                    maxWidth: { xs: 'calc(100vw - 24px)', sm: 300 },
                    px: 1.75,
                    py: 1.25,
                    borderRadius: '14px',
                    border: `1px solid ${c.borderStrong}`,
                    borderTop: `3px solid ${said ? toneColor[said.tone] : c.accent}`,
                    bgcolor: c.surface,
                    boxShadow: shadow.lg,
                    cursor: 'pointer',
                  }}
                >
                  <Box
                    ref={setArrow}
                    aria-hidden
                    sx={{
                      position: 'absolute', top: -9, width: 12, height: 12,
                      '&::before': { content: '""', position: 'absolute', inset: 0, bgcolor: said ? toneColor[said.tone] : c.accent, transform: 'rotate(45deg)', borderRadius: '2px' },
                    }}
                  />
                  <Typography sx={{ fontSize: '.72rem', fontWeight: 750, color: said ? toneColor[said.tone] : c.accent, mb: 0.25 }}>Бит</Typography>
                  <Typography sx={{ fontSize: '.875rem', lineHeight: 1.45, color: c.text }}>{said?.text}</Typography>
                </Box>
              </ClickAwayListener>
            </Box>
          </Grow>
        )}
      </Popper>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        aria-labelledby={titleId}
        fullWidth
        maxWidth="xs"
        sx={{ '& .MuiDialog-container': { alignItems: { xs: 'flex-end', sm: 'flex-start' }, justifyContent: { xs: 'center', sm: 'flex-end' } } }}
        slotProps={{
          paper: {
            sx: {
              m: { xs: 1.5, md: 3 }, mt: { sm: 9 }, width: { xs: 'calc(100% - 24px)', md: 390 },
              border: `1px solid ${c.borderStrong}`, borderRadius: '20px',
              background: c.surface, boxShadow: shadow.lg,
            },
          },
        }}
      >
        <DialogTitle id={titleId} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, pb: 1 }}>
          <BitAvatar height={52} />
          Бит
          <IconButton aria-label="Закрыть подсказку" onClick={() => setOpen(false)} sx={{ ml: 'auto' }}>
            <Close />
          </IconButton>
        </DialogTitle>
        <DialogContent>
          <Typography variant="caption" sx={{ mb: 1, display: 'block', color: c.accent }}>{comment}</Typography>
          <Typography aria-live="polite" color="text.secondary">
            {tips[section][alternate ? 1 : 0]}
          </Typography>
          <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap', mt: 2, gap: 1 }}>
            {keepPracticing ? (
              <Button variant="contained" onClick={() => setOpen(false)}>Продолжить</Button>
            ) : (
              <Button
                component={RouterLink}
                to={to}
                variant="contained"
                endIcon={<ArrowForward />}
                onClick={() => setOpen(false)}
              >
                {action}
              </Button>
            )}
            <Button startIcon={<Loop />} onClick={() => setAlternate((previous) => !previous)}>
              Другой совет
            </Button>
          </Stack>
        </DialogContent>
      </Dialog>
    </>
  );
};

export const PracticeMascot = () => {
  const { pathname } = useLocation();
  // «Чувства» живут вне панели: панель пересоздаётся на каждой странице, а сон и счётчик кликов — нет.
  const selfRef = useRef<HTMLElement | null>(null);
  useBitSenses(selfRef);
  return <MascotPanel key={pathname} pathname={pathname} selfRef={selfRef} />;
};
