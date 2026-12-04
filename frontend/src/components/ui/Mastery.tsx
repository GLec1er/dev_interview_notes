import { useState, type MouseEvent, type ReactNode } from 'react';
import { Box, Button, CircularProgress, IconButton, ListItemIcon, ListItemText, ListSubheader, Menu, MenuItem, Tooltip, alpha, type SxProps, type Theme } from '@mui/material';
import {
  CheckCircle as PassedIcon,
  HighlightOff as FailedIcon,
  IncompleteCircle as PartialIcon,
  RadioButtonUnchecked as NoneIcon,
} from '@mui/icons-material';
import { radius, useTokens } from '../../theme/tokens';
import type { MasteryLevel } from '../../types';
import { MASTERY_HINT, MASTERY_LABEL, MASTERY_LEVELS, masteryText, useMasteryColor } from './masteryLevels';

export const MasteryIcon = ({ level, fontSize = 'small', sx }: { level: MasteryLevel | null; fontSize?: 'small' | 'inherit' | 'medium'; sx?: SxProps<Theme> }) => {
  const Icon = level === 'passed' ? PassedIcon : level === 'partial' ? PartialIcon : level === 'failed' ? FailedIcon : NoneIcon;
  return <Icon fontSize={fontSize} sx={sx} />;
};

interface MenuProps {
  anchorEl: HTMLElement | null;
  onClose: () => void;
  level: MasteryLevel | null;
  onSelect: (level: MasteryLevel | null) => void;
  /** Пора повторить: та же оценка засчитывается как повторение, а не игнорируется. */
  due?: boolean;
}

const MasteryMenu = ({ anchorEl, onClose, level, onSelect, due = false }: MenuProps) => {
  const color = useMasteryColor();
  const pick = (value: MasteryLevel | null) => {
    onClose();
    if (value !== level || (due && value !== null)) onSelect(value);
  };
  return (
    <Menu anchorEl={anchorEl} open={Boolean(anchorEl)} onClose={onClose} slotProps={{ paper: { sx: { minWidth: 240 } } }}>
      {due && (
        <ListSubheader sx={{ lineHeight: 1.4, py: 1, whiteSpace: 'normal', maxWidth: 280 }}>Пора повторить: ответьте по памяти и отметьте заново</ListSubheader>
      )}
      {MASTERY_LEVELS.map((value) => (
        <MenuItem key={value} selected={!due && value === level} onClick={() => pick(value)}>
          <ListItemIcon sx={{ color: color(value).fg }}>
            <MasteryIcon level={value} />
          </ListItemIcon>
          <ListItemText primary={MASTERY_LABEL[value]} secondary={MASTERY_HINT[value]} />
        </MenuItem>
      ))}
      {level && (
        <MenuItem onClick={() => pick(null)}>
          <ListItemIcon>
            <MasteryIcon level={null} />
          </ListItemIcon>
          <ListItemText primary="Снять отметку" />
        </MenuItem>
      )}
    </Menu>
  );
};

const useMenuAnchor = () => {
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  return { anchorEl, open: (e: MouseEvent<HTMLElement>) => setAnchorEl(e.currentTarget), close: () => setAnchorEl(null) };
};

interface ControlProps {
  level: MasteryLevel | null;
  onSelect: (level: MasteryLevel | null) => void;
  disabled?: boolean;
  due?: boolean;
}

/** Иконка-статус в строке списка: по клику — выбор степени знания. */
export const MasteryIconButton = ({ level, onSelect, disabled, due, size = 40 }: ControlProps & { size?: number }) => {
  const { c } = useTokens();
  const color = useMasteryColor();
  const menu = useMenuAnchor();
  const label = disabled ? 'Статус прохождения недоступен' : `Степень знания: ${masteryText(level)}${due ? ', пора повторить' : ''}. Изменить`;
  return (
    <>
      <Tooltip title={disabled ? label : due ? `${masteryText(level)} · пора повторить` : masteryText(level)}>
        <span>
          <IconButton
            aria-label={label}
            aria-haspopup="menu"
            onClick={menu.open}
            disabled={disabled}
            sx={{ width: size, height: size, color: color(level).fg, '&.Mui-focusVisible': { outline: `2px solid ${c.accent}`, outlineOffset: 1 } }}
          >
            <MasteryIcon level={level} sx={{ fontSize: 19 }} />
          </IconButton>
        </span>
      </Tooltip>
      <MasteryMenu anchorEl={menu.anchorEl} onClose={menu.close} level={level} onSelect={onSelect} due={due} />
    </>
  );
};

/** Кнопка на странице вопроса: показывает уровень, по клику — меню выбора. */
export const MasteryButton = ({
  level,
  onSelect,
  disabled,
  due,
  loading,
  sx,
  emptyLabel = 'Отметить знание',
  children,
}: ControlProps & { loading?: boolean; sx?: SxProps<Theme>; emptyLabel?: string; children?: ReactNode }) => {
  const color = useMasteryColor();
  const menu = useMenuAnchor();
  const tone = color(level);
  return (
    <>
      <Button
        variant="outlined"
        onClick={menu.open}
        disabled={disabled}
        aria-haspopup="menu"
        startIcon={loading ? <CircularProgress size={14} color="inherit" /> : <MasteryIcon level={level} />}
        sx={[
          level !== null && { color: tone.fg, borderColor: alpha(tone.fg, 0.45), bgcolor: tone.bg, '&:hover': { borderColor: tone.fg, bgcolor: tone.bg } },
          ...(Array.isArray(sx) ? sx : [sx]),
        ]}
      >
        {level ? MASTERY_LABEL[level] : emptyLabel}
        {children}
      </Button>
      <MasteryMenu anchorEl={menu.anchorEl} onClose={menu.close} level={level} onSelect={onSelect} due={due} />
    </>
  );
};

/** Небольшая плашка уровня (шапка вопроса, итоги собеседования). */
export const MasteryChip = ({ level }: { level: MasteryLevel }) => {
  const tone = useMasteryColor()(level);
  return (
    <Box
      component="span"
      sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, height: 22, px: 1, borderRadius: `${radius.sm}px`, bgcolor: tone.bg, color: tone.fg, fontSize: '0.75rem', fontWeight: 600 }}
    >
      <MasteryIcon level={level} sx={{ fontSize: 14 }} />
      {MASTERY_LABEL[level]}
    </Box>
  );
};
