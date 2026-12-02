import { useState } from 'react';
import { Box, Button, Container, Link, Stack, Typography } from '@mui/material';
import { ArrowOutward, ChatBubbleOutline } from '@mui/icons-material';
import { Link as RouterLink } from 'react-router-dom';
import { fonts, wideFrame } from '../../theme/tokens';
import { FeedbackDialog } from '../FeedbackDialog';
import { LogoMark } from './Logo';

const linkSx = {
  color: '#e5cdb9', fontSize: '0.875rem', display: 'inline-flex', alignItems: 'center', gap: 0.6,
  '&:hover': { color: '#fff5e8' },
  '&:focus-visible': { outline: '2px solid #f1ba89', outlineOffset: 3 },
} as const;

export const AppFooter = () => {
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  return (
    <Box
      component="footer"
      sx={{
        mt: 'auto', borderTop: '1px solid #705238', color: '#fcf2e5',
        background: 'radial-gradient(ellipse at 10% 100%, #402d20, #28211a 46%, #211c17 85%)',
      }}
    >
      <Container maxWidth={false} sx={wideFrame}>
        <Box
          sx={{
            display: 'grid', py: { xs: 3, md: 4 }, gap: { xs: 2.5, md: 4 }, alignItems: 'start',
            gridTemplateColumns: { xs: '1fr 1fr', md: 'minmax(0, 1.5fr) minmax(0, 1fr) minmax(0, 1fr)' },
          }}
        >
          <Link
            component={RouterLink}
            to="/"
            underline="none"
            sx={{ ...linkSx, gridColumn: { xs: '1 / -1', md: 1 }, color: '#fcf2e5', width: 'fit-content', gap: 1 }}
          >
            <LogoMark size={26} />
            <Typography component="span" sx={{ fontWeight: 700, fontSize: '1.125rem' }}>InterviewBox</Typography>
          </Link>

          <Stack component="nav" aria-label="Навигация в подвале" spacing={1} alignItems="flex-start">
            <Typography component="span" sx={{ mb: 0.25, color: '#f1ba89', fontWeight: 700, fontSize: '0.85rem' }}>
              Подготовка
            </Typography>
            <Link component={RouterLink} to="/questions" underline="none" sx={linkSx}>Вопросы</Link>
            <Link component={RouterLink} to="/companies" underline="none" sx={linkSx}>Компании</Link>
            <Link component={RouterLink} to="/roadmap" underline="none" sx={linkSx}>Роадмапы</Link>
          </Stack>

          <Stack spacing={1} alignItems="flex-start" sx={{ justifySelf: { md: 'end' }, minWidth: 0 }}>
            <Typography component="span" sx={{ mb: 0.25, color: '#f1ba89', fontWeight: 700, fontSize: '0.85rem' }}>
              Связь
            </Typography>
            <Link href="https://t.me/sandbox_devv" target="_blank" rel="noopener noreferrer" underline="none" sx={linkSx}>
              Telegram <ArrowOutward aria-hidden sx={{ fontSize: 14 }} />
            </Link>
            <Button
              size="small"
              variant="text"
              onClick={() => setFeedbackOpen(true)}
              sx={{
                ...linkSx, minHeight: 0, p: 0, whiteSpace: 'normal', textAlign: 'left',
                '&:hover': { color: '#fff5e8', background: 'none' },
              }}
            >
              <ChatBubbleOutline aria-hidden sx={{ fontSize: 14, flexShrink: 0 }} />
              Обратная связь
            </Button>
          </Stack>
        </Box>

        <Typography
          component="div"
          sx={{ py: 1.75, borderTop: '1px solid #68513c', color: '#dcc2aa', fontFamily: fonts.mono, fontSize: '0.75rem' }}
        >
          © {new Date().getFullYear()} InterviewBox
        </Typography>
      </Container>
      <FeedbackDialog open={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
    </Box>
  );
};
