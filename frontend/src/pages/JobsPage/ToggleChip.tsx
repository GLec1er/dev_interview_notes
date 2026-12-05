import { Chip } from '@mui/material';
import { Check } from '@mui/icons-material';
import { useTokens } from '../../theme/tokens';

/** Чип-переключатель: выбранный заметно подсвечен акцентом и отмечен галочкой. */
export const ToggleChip = ({
  label,
  on,
  onClick,
}: {
  label: string;
  on: boolean;
  onClick: () => void;
}) => {
  const { c } = useTokens();
  return (
    <Chip
      clickable
      variant="outlined"
      aria-pressed={on}
      onClick={onClick}
      label={label}
      icon={on ? <Check fontSize="small" /> : undefined}
      sx={
        on
          ? {
              borderColor: c.accent,
              backgroundColor: c.accentSoft,
              color: c.accent,
              fontWeight: 600,
              '& .MuiChip-icon': { color: c.accent },
              '&:hover, &.MuiChip-clickable:hover': { backgroundColor: c.accentSoft },
            }
          : undefined
      }
    />
  );
};
