import { Avatar, Box, Chip } from '@mui/material';
import type { ChipProps } from '@mui/material';
import { getDifficultyColors, getDifficultyLabel } from '../../utils/difficulty';
import { useTokens } from '../../theme/tokens';

type BaseProps = Omit<ChipProps, 'label' | 'color' | 'variant'>;

export const DifficultyChip = ({ difficulty, sx, ...rest }: BaseProps & { difficulty?: string | null }) => {
  const { mode } = useTokens();
  const col = getDifficultyColors(difficulty, mode);
  return (
    <Chip
      size="small"
      label={
        <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}>
          <Box component="span" sx={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: col.fg, flexShrink: 0 }} />
          {getDifficultyLabel(difficulty)}
        </Box>
      }
      sx={[{ color: col.fg, backgroundColor: col.bg, borderColor: col.border }, ...(Array.isArray(sx) ? sx : [sx])]}
      {...rest}
    />
  );
};

export const CategoryChip = ({ name, ...rest }: BaseProps & { name: string }) => <Chip size="small" label={name} {...rest} />;

export const CompanyChip = ({ name, logoUrl, ...rest }: BaseProps & { name: string; logoUrl?: string | null }) => (
  <Chip
    size="small"
    avatar={
      logoUrl ? (
        <Avatar src={logoUrl} alt="" sx={{ width: '16px !important', height: '16px !important', ml: '4px !important', backgroundColor: '#fff' }} />
      ) : undefined
    }
    label={name}
    {...rest}
  />
);
