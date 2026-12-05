import { type ReactNode, useState } from 'react';
import { Box, Button, ButtonBase, Container, Link, Stack, Typography, alpha } from '@mui/material';
import { ArrowOutward, ArrowUpward, ChatBubbleOutline, GitHub, Telegram } from '@mui/icons-material';
import { Link as RouterLink } from 'react-router-dom';
import { useAuth } from '../../context/auth-context';
import { useHome } from '../../queries/home';
import { plural } from '../../utils/difficulty';
import { fonts, radius, useTokens, wideFrame } from '../../theme/tokens';
import { FeedbackDialog } from '../FeedbackDialog';
import { LogoMark, Wordmark } from './Logo';
import { NAV_ITEMS } from './nav';

const TELEGRAM_URL = 'https://t.me/sandbox_devv';
const AUTHOR = { name: 'GLec1er', url: 'https://github.com/GLec1er' };

/** Мини-терминал: живые цифры каталога вместо пустого места. */
const Terminal = () => {
  const { c } = useTokens();
  const { data } = useHome();
  const q = data?.stats?.questions_count ?? 0;
  const co = data?.stats?.companies_with_questions_count ?? 0;
  const prompt = (
    <Box component="span" aria-hidden sx={{ color: c.accent, userSelect: 'none' }}>
      ${' '}
    </Box>
  );
  return (
    <Box
      sx={{
        width: '100%', maxWidth: 400, borderRadius: `${radius.lg}px`, overflow: 'hidden',
        border: `1px solid ${c.border}`, backgroundColor: c.bg, fontFamily: fonts.mono, fontSize: '0.78rem',
        '@keyframes ibFooterCaret': { '0%, 49%': { opacity: 1 }, '50%, 100%': { opacity: 0 } },
      }}
    >
      <Stack direction="row" alignItems="center" spacing={0.75} sx={{ px: 1.5, height: 30, borderBottom: `1px solid ${c.border}` }}>
        {['#ff5f57', '#febc2e', '#28c840'].map((dot) => (
          <Box key={dot} aria-hidden sx={{ width: 9, height: 9, borderRadius: '50%', backgroundColor: dot, opacity: 0.85 }} />
        ))}
        <Box component="span" sx={{ pl: 1, color: c.textSubtle, fontSize: '0.7rem' }}>
          ~/interviewbox
        </Box>
      </Stack>
      <Stack spacing={0.5} sx={{ px: 1.75, py: 1.5, color: c.textMuted, lineHeight: 1.6 }}>
        <Box>
          {prompt}
          <Box component="span" sx={{ color: c.text }}>make offer</Box>
        </Box>
        {q > 0 && (
          <Box>
            <Box component="span" sx={{ color: c.success }}>✓</Box> {q} {plural(q, ['вопрос', 'вопроса', 'вопросов'])} с разбором
          </Box>
        )}
        {co > 0 && (
          <Box>
            <Box component="span" sx={{ color: c.success }}>✓</Box> {co} {plural(co, ['компания', 'компании', 'компаний'])} с реальными собесами
          </Box>
        )}
        <Box>
          <Box component="span" sx={{ color: c.warning }}>›</Box> следующий шаг — твой
          <Box
            component="span"
            aria-hidden
            sx={{
              display: 'inline-block', width: '0.55em', height: '1.05em', ml: 0.5, verticalAlign: 'text-bottom',
              backgroundColor: c.accent, animation: 'ibFooterCaret 1.1s steps(1) infinite',
              '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
            }}
          />
        </Box>
      </Stack>
    </Box>
  );
};

const Column = ({ title, label, children }: { title: string; label?: string; children: ReactNode }) => {
  const { c } = useTokens();
  return (
    <Stack component={label ? 'nav' : 'div'} aria-label={label} spacing={1.25} alignItems="flex-start" sx={{ minWidth: 0 }}>
      {/* заголовок колонки — как комментарий в коде */}
      <Typography component="h2" sx={{ mb: 0.25, fontFamily: fonts.mono, fontSize: '0.72rem', fontWeight: 600, color: c.textSubtle }}>
        <Box component="span" aria-hidden sx={{ color: c.accent }}>
          //{' '}
        </Box>
        {title}
      </Typography>
      {children}
    </Stack>
  );
};

export const AppFooter = () => {
  const { c, shadow } = useTokens();
  const { isAuthenticated } = useAuth();
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  const focusSx = { '&:focus-visible': { outline: 'none', boxShadow: shadow.focus, borderRadius: `${radius.xs}px` } } as const;
  const linkSx = {
    color: c.textMuted, fontSize: '0.875rem', display: 'inline-flex', alignItems: 'center', gap: 0.75,
    transition: 'color .15s ease',
    '&:hover': { color: c.text },
    ...focusSx,
  } as const;
  const pillSx = {
    gap: 0.75, height: 30, px: 1.25, borderRadius: `${radius.pill}px`, border: `1px solid ${c.border}`,
    fontFamily: fonts.mono, fontSize: '0.75rem', color: c.textMuted, backgroundColor: c.bg,
    transition: 'color .15s ease, border-color .15s ease',
    '&:hover': { color: c.text, borderColor: c.borderStrong },
    ...focusSx,
  } as const;

  const toTop = () => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
  };

  return (
    <Box
      component="footer"
      sx={{
        mt: 'auto', position: 'relative', overflow: 'hidden',
        backgroundColor: c.surface, borderTop: `1px solid ${c.border}`,
        // точечная сетка, как на миллиметровке редактора, гаснет к центру
        '&::before': {
          content: '""', position: 'absolute', inset: 0, pointerEvents: 'none',
          backgroundImage: `radial-gradient(${alpha(c.text, 0.09)} 1px, transparent 1px)`,
          backgroundSize: '18px 18px',
          maskImage: 'linear-gradient(100deg, #000, transparent 45%, transparent 70%, #000)',
        },
      }}
    >
      <Container maxWidth={false} sx={{ ...wideFrame, position: 'relative' }}>
        <Box
          sx={{
            display: 'grid', pt: { xs: 4, md: 5 }, pb: { xs: 4, md: 5 }, columnGap: 6, rowGap: 4,
            alignItems: 'start',
            gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1fr) auto', lg: 'minmax(0, 360px) minmax(0, 1fr) auto' },
          }}
        >
          <Stack spacing={1.75} alignItems="flex-start" sx={{ maxWidth: 360 }}>
            <Link
              component={RouterLink}
              to="/"
              underline="none"
              aria-label="InterviewBox — на главную"
              sx={{ display: 'inline-flex', alignItems: 'center', gap: 1, color: c.text, ...focusSx }}
            >
              <LogoMark size={28} />
              <Wordmark fontSize="1.1rem" />
            </Link>
            <Typography sx={{ color: c.textMuted, fontSize: '0.875rem', lineHeight: 1.6 }}>
              Практика для техсобеса: вопросы по Python, SQL и алгоритмам, задачи из реальных компаний и роадмапы с прогрессом.
            </Typography>
            <Button
              component="a"
              href={TELEGRAM_URL}
              target="_blank"
              rel="noopener noreferrer"
              size="small"
              variant="outlined"
              startIcon={<Telegram sx={{ fontSize: '17px !important' }} />}
              sx={{ borderRadius: `${radius.pill}px`, px: 1.5, color: c.text, borderColor: c.border, backgroundColor: c.bg, '&:hover': { borderColor: c.accentBorder, backgroundColor: c.accentSoft } }}
            >
              Канал в Telegram
            </Button>
          </Stack>

          <Box sx={{ display: { xs: 'none', sm: 'flex' }, justifyContent: { lg: 'center' }, gridRow: { md: 2, lg: 'auto' } }}>
            <Terminal />
          </Box>

          <Box
            sx={{
              gridRow: { md: '1 / span 2', lg: 'auto' },
              display: 'grid', columnGap: { xs: 3, sm: 6, lg: 8 }, rowGap: 3,
              gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', sm: 'repeat(3, max-content)' },
            }}
          >
            <Column title="разделы" label="Разделы сайта">
              {NAV_ITEMS.map(({ label, to }) => (
                <Link key={to} component={RouterLink} to={to} underline="none" sx={linkSx}>
                  {label}
                </Link>
              ))}
            </Column>

            <Column title="аккаунт">
              {isAuthenticated ? (
                <Link component={RouterLink} to="/profile" underline="none" sx={linkSx}>
                  Профиль и прогресс
                </Link>
              ) : (
                <>
                  <Link component={RouterLink} to="/register" underline="none" sx={linkSx}>
                    Регистрация
                  </Link>
                  <Link component={RouterLink} to="/login" underline="none" sx={linkSx}>
                    Войти
                  </Link>
                </>
              )}
            </Column>

            <Column title="связь">
              <Link href={TELEGRAM_URL} target="_blank" rel="noopener noreferrer" underline="none" sx={linkSx}>
                Telegram <ArrowOutward aria-hidden sx={{ fontSize: 13 }} />
              </Link>
              <Link href={AUTHOR.url} target="_blank" rel="noopener noreferrer" underline="none" sx={linkSx}>
                GitHub автора <ArrowOutward aria-hidden sx={{ fontSize: 13 }} />
              </Link>
              <ButtonBase onClick={() => setFeedbackOpen(true)} sx={{ ...linkSx, fontFamily: 'inherit', textAlign: 'left' }}>
                Обратная связь
                <ChatBubbleOutline aria-hidden sx={{ fontSize: 13 }} />
              </ButtonBase>
            </Column>
          </Box>
        </Box>

        {/* нижняя строка — как статус-бар редактора */}
        <Stack
          direction="row"
          alignItems="center"
          justifyContent="space-between"
          flexWrap="wrap"
          useFlexGap
          gap={1.5}
          sx={{ py: 2, borderTop: `1px solid ${c.border}`, color: c.textSubtle, fontFamily: fonts.mono, fontSize: '0.75rem' }}
        >
          <Box component="span">© {new Date().getFullYear()} InterviewBox</Box>

          <Stack direction="row" alignItems="center" spacing={1} sx={{ order: { xs: 3, sm: 0 } }}>
            <Box component="span">сайт сделал</Box>
            <ButtonBase
              component="a"
              href={AUTHOR.url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${AUTHOR.name} на GitHub`}
              sx={{ ...pillSx, color: c.text, '& .gh': { transition: 'transform .2s ease' }, '&:hover .gh': { transform: 'rotate(-10deg) scale(1.1)' } }}
            >
              <GitHub className="gh" aria-hidden sx={{ fontSize: 15 }} />
              {AUTHOR.name}
            </ButtonBase>
          </Stack>

          <ButtonBase onClick={toTop} sx={{ ...pillSx, '& svg': { transition: 'transform .15s ease' }, '&:hover svg': { transform: 'translateY(-2px)' } }}>
            наверх <ArrowUpward aria-hidden sx={{ fontSize: 13 }} />
          </ButtonBase>
        </Stack>
      </Container>
      <FeedbackDialog open={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
    </Box>
  );
};
