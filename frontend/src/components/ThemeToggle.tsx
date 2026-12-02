import { IconButton, Tooltip } from '@mui/material';
import { DarkModeOutlined, LightModeOutlined } from '@mui/icons-material';
import { useTheme } from '../context/theme-context';

export const ThemeToggle = () => {
  const { mode, toggleTheme } = useTheme();
  const label = mode === 'light' ? 'Тёмная тема' : 'Светлая тема';

  return (
    <Tooltip title={label}>
      <IconButton onClick={toggleTheme} size="small" aria-label={label}>
        {mode === 'light' ? <DarkModeOutlined fontSize="small" /> : <LightModeOutlined fontSize="small" />}
      </IconButton>
    </Tooltip>
  );
};
