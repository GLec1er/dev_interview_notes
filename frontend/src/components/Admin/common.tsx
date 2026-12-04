import type { ReactNode } from 'react';
import { Alert, Box, Chip, Stack, Tooltip, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import { useTokens } from '../../theme/tokens';
import { CONTENT_MANAGED_HINT } from './contentManaged';

interface SectionHeaderProps {
  title: string;
  count?: string;
  action?: ReactNode;
}

export const SectionHeader = ({ title, count, action }: SectionHeaderProps) => (
  <Stack
    direction={{ xs: 'column', sm: 'row' }}
    spacing={2}
    justifyContent="space-between"
    alignItems={{ xs: 'stretch', sm: 'center' }}
    sx={{ mb: 2.5 }}
  >
    <Box sx={{ minWidth: 0 }}>
      <Typography variant="h5" component="h2">
        {title}
      </Typography>
      {count && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          {count}
        </Typography>
      )}
    </Box>
    {action && <Box sx={{ flexShrink: 0 }}>{action}</Box>}
  </Stack>
);

interface StatusChipProps {
  active: boolean;
  activeLabel: string;
  inactiveLabel: string;
}

export const StatusChip = ({ active, activeLabel, inactiveLabel }: StatusChipProps) => {
  const { c } = useTokens();
  return (
    <Chip
      size="small"
      label={active ? activeLabel : inactiveLabel}
      sx={{
        color: active ? c.success : c.textMuted,
        backgroundColor: active ? c.successSoft : c.surface2,
        borderColor: active ? alpha(c.success, 0.3) : c.border,
      }}
    />
  );
};


export const ContentSourceChip = () => (
  <Tooltip title={CONTENT_MANAGED_HINT}>
    <Chip label="из content/" size="small" variant="outlined" sx={{ ml: 1 }} />
  </Tooltip>
);

/** Плашка над списком, целиком управляемым content/ (например, шаги роадмапа). */
export const ContentManagedNotice = ({ file }: { file: string }) => (
  <Alert severity="info" sx={{ mb: 2 }}>
    Управляется каталогом content/ — меняйте файл <code>{file}</code> в репозитории. Изменения применятся при
    следующем деплое.
  </Alert>
);
