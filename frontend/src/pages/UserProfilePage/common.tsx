import type { ReactNode } from 'react';
import { Box, Stack, Typography } from '@mui/material';
import type { SxProps, Theme } from '@mui/material';
import { questionCompletionService } from '../../services/questionCompletionService';
import { radius, useTokens } from '../../theme/tokens';

export type CompletionStats = Awaited<ReturnType<typeof questionCompletionService.getCompletionStats>>;
export type CategoryStat = Awaited<
  ReturnType<typeof questionCompletionService.getCompletionStatsByCategory>
>['items'][number];

interface ProfileCardProps {
  title?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  sx?: SxProps<Theme>;
}

export const ProfileCard = ({ title, action, children, sx }: ProfileCardProps) => {
  const { c } = useTokens();
  return (
    <Box
      sx={[
        {
          p: { xs: 2, sm: 3 },
          border: `1px solid ${c.border}`,
          borderRadius: `${radius.lg}px`,
          backgroundColor: c.surface,
          minWidth: 0,
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      {(title || action) && (
        <Stack direction="row" alignItems="center" justifyContent="space-between" useFlexGap sx={{ mb: 2, flexWrap: 'wrap', columnGap: 2, rowGap: 1 }}>
          {title && (
            <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 600 }}>
              {title}
            </Typography>
          )}
          {action}
        </Stack>
      )}
      {children}
    </Box>
  );
};
