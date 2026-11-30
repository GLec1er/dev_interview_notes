import { useState } from 'react';
import { Box, Button, Container, Link, Stack, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { useTokens } from '../../theme/tokens';
import { FeedbackDialog } from '../FeedbackDialog';
import { LogoMark } from './Logo';

const linkSx = { color: 'text.secondary', fontSize: '0.8125rem', '&:hover': { color: 'text.primary' } } as const;

export const AppFooter = () => {
  const { c } = useTokens();
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  return (
    <Box component="footer" sx={{ borderTop: `1px solid ${c.border}`, mt: 'auto' }}>
      <Container maxWidth="lg">
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={{ xs: 2, sm: 3 }}
          alignItems={{ xs: 'flex-start', sm: 'center' }}
          justifyContent="space-between"
          sx={{ py: 3 }}
        >
          <Stack direction="row" spacing={1.25} alignItems="center">
            <LogoMark size={18} />
            <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.8125rem' }}>
              © {new Date().getFullYear()} InterviewBox
            </Typography>
          </Stack>

          <Stack direction="row" spacing={2.5} alignItems="center" sx={{ flexWrap: 'wrap', rowGap: 1 }}>
            <Link component={RouterLink} to="/questions" underline="none" sx={linkSx}>
              Вопросы
            </Link>
            <Link component={RouterLink} to="/companies" underline="none" sx={linkSx}>
              Компании
            </Link>
            <Link href="https://t.me/sandbox_devv" target="_blank" rel="noopener noreferrer" underline="none" sx={linkSx}>
              Telegram
            </Link>
            <Button
              size="small"
              variant="text"
              onClick={() => setFeedbackOpen(true)}
              sx={{ ...linkSx, minHeight: 0, p: 0, '&:hover': { color: 'text.primary', background: 'none' } }}
            >
              Обратная связь
            </Button>
          </Stack>
        </Stack>
      </Container>
      <FeedbackDialog open={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
    </Box>
  );
};
