import type { ReactNode } from 'react';
import { Box, Button, Chip, CircularProgress, Divider, Stack, Typography, alpha } from '@mui/material';
import { Logout as LogoutIcon } from '@mui/icons-material';
import type { User } from '../../types';
import { useTokens } from '../../theme/tokens';

const InfoRow = ({ label, children }: { label: string; children: ReactNode }) => (
  <Stack
    direction={{ xs: 'column', sm: 'row' }}
    spacing={{ xs: 0.5, sm: 2 }}
    alignItems={{ xs: 'flex-start', sm: 'center' }}
    justifyContent="space-between"
    sx={{ py: 1.5 }}
  >
    <Typography variant="body2" color="text.secondary" sx={{ flexShrink: 0 }}>
      {label}
    </Typography>
    <Box sx={{ minWidth: 0, textAlign: { sm: 'right' }, overflowWrap: 'anywhere' }}>{children}</Box>
  </Stack>
);

interface SecurityPanelProps {
  user: User;
  isLoggingOut: boolean;
  onLogout: () => void;
}

export const SecurityPanel = ({ user, isLoggingOut, onLogout }: SecurityPanelProps) => {
  const { c } = useTokens();

  const statusChip = (ok: boolean, okLabel: string, badLabel: string) => (
    <Chip
      size="small"
      label={ok ? okLabel : badLabel}
      sx={
        ok
          ? { backgroundColor: c.successSoft, borderColor: alpha(c.success, 0.3), color: c.success }
          : { backgroundColor: c.warningSoft, borderColor: alpha(c.warning, 0.3), color: c.warning }
      }
    />
  );

  return (
    <Box>
      <Stack divider={<Divider flexItem />}>
        <InfoRow label="Email">
          <Stack direction="row" spacing={1} alignItems="center" useFlexGap sx={{ flexWrap: 'wrap', rowGap: 0.5 }}>
            <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>
              {user.email}
            </Typography>
            {statusChip(user.email_verified, 'Подтверждён', 'Не подтверждён')}
          </Stack>
        </InfoRow>
        <InfoRow label="Статус аккаунта">{statusChip(user.is_active, 'Активен', 'Неактивен')}</InfoRow>
        <InfoRow label="Роль">
          <Typography variant="body2">{user.is_admin ? 'Администратор' : 'Пользователь'}</Typography>
        </InfoRow>
        {user.last_login && (
          <InfoRow label="Последний вход">
            <Typography variant="body2">{new Date(user.last_login).toLocaleString('ru-RU')}</Typography>
          </InfoRow>
        )}
      </Stack>

      <Divider sx={{ mt: 0.5, mb: 2.5 }} />

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }} justifyContent="space-between">
        <Typography variant="body2" color="text.secondary">
          Завершить сеанс на этом устройстве.
        </Typography>
        <Button
          variant="outlined"
          onClick={onLogout}
          disabled={isLoggingOut}
          startIcon={isLoggingOut ? <CircularProgress size={14} color="inherit" /> : <LogoutIcon />}
          sx={{ minHeight: 36, flexShrink: 0 }}
        >
          Выйти из аккаунта
        </Button>
      </Stack>
    </Box>
  );
};
