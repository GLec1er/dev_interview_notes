import { IconButton, InputAdornment, TextField } from '@mui/material';
import type { SxProps, Theme } from '@mui/material';
import { Close, Search } from '@mui/icons-material';

interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  fullWidth?: boolean;
  maxLength?: number;
  sx?: SxProps<Theme>;
}

export const SearchInput = ({ value, onChange, placeholder = 'Поиск', autoFocus, fullWidth = true, maxLength, sx }: SearchInputProps) => (
  <TextField
    value={value}
    onChange={(e) => onChange(e.target.value)}
    placeholder={placeholder}
    autoFocus={autoFocus}
    fullWidth={fullWidth}
    sx={sx}
    slotProps={{
      htmlInput: { 'aria-label': placeholder, type: 'search', maxLength },
      input: {
        startAdornment: (
          <InputAdornment position="start">
            <Search sx={{ fontSize: 18, color: 'text.secondary' }} />
          </InputAdornment>
        ),
        endAdornment: value ? (
          <InputAdornment position="end">
            <IconButton size="small" onClick={() => onChange('')} aria-label="Очистить поиск" edge="end">
              <Close sx={{ fontSize: 16 }} />
            </IconButton>
          </InputAdornment>
        ) : undefined,
      },
    }}
  />
);
