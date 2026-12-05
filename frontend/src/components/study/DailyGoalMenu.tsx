import { useState } from 'react';
import { Box, Button, Divider, ListItemText, Menu, MenuItem, Stack, TextField } from '@mui/material';
import { useSetDailyGoal } from '../../queries/study';
import { plural } from '../../utils/difficulty';
import { GOAL_MAX, GOAL_PRESETS, QUESTIONS } from './study';

interface DailyGoalMenuProps {
  anchorEl: HTMLElement | null;
  onClose: () => void;
  goal: number | null;
}

/** Выбор цели на день: готовые варианты, своё число или «без цели». */
export const DailyGoalMenu = ({ anchorEl, onClose, goal }: DailyGoalMenuProps) => {
  const setGoal = useSetDailyGoal();
  const [custom, setCustom] = useState('');
  const customValue = Number(custom);
  const customValid = Number.isInteger(customValue) && customValue >= 1 && customValue <= GOAL_MAX;

  const pick = (value: number | null) => {
    onClose();
    setCustom('');
    if (value !== goal) setGoal.mutate(value);
  };

  return (
    <Menu anchorEl={anchorEl} open={Boolean(anchorEl)} onClose={onClose} slotProps={{ paper: { sx: { minWidth: 230 } } }}>
      {GOAL_PRESETS.map((n) => (
        <MenuItem key={n} selected={goal === n} onClick={() => pick(n)}>
          <ListItemText primary={`${n} ${plural(n, QUESTIONS)} в день`} />
        </MenuItem>
      ))}
      <Box
        component="form"
        onSubmit={(e) => {
          e.preventDefault();
          if (customValid) pick(customValue);
        }}
        onKeyDown={(e) => e.stopPropagation()}
        sx={{ px: 2, py: 1 }}
      >
        <Stack direction="row" spacing={1} alignItems="center">
          <TextField
            size="small"
            type="number"
            label="Своё число"
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            slotProps={{ htmlInput: { min: 1, max: GOAL_MAX, inputMode: 'numeric' } }}
            sx={{ width: 120 }}
          />
          <Button type="submit" size="small" disabled={!customValid}>
            OK
          </Button>
        </Stack>
      </Box>
      {goal !== null && <Divider />}
      {goal !== null && (
        <MenuItem onClick={() => pick(null)}>
          <ListItemText primary="Без цели" secondary="Серия всё равно считается" />
        </MenuItem>
      )}
    </Menu>
  );
};
