import { Box, CircularProgress, Stack, Switch, Tooltip } from '@mui/material';
import { StatusChip } from '../common';

interface PublishToggleProps {
  published: boolean;
  updating: boolean;
  /** Записи из content/ управляются импортом: переключатель недоступен. */
  disabled?: boolean;
  onToggle: () => void;
}

export const PublishToggle = ({ published, updating, disabled, onToggle }: PublishToggleProps) => (
  <Stack direction="row" spacing={0.5} alignItems="center">
    <Tooltip title={published ? 'Снять с публикации' : 'Опубликовать'} placement="top">
      <Box
        component="span"
        sx={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 58, height: 38 }}
      >
        {updating ? (
          <CircularProgress size={18} />
        ) : (
          <Switch
            checked={published}
            disabled={disabled}
            onChange={onToggle}
            slotProps={{ input: { 'aria-label': published ? 'Снять с публикации' : 'Опубликовать' } }}
          />
        )}
      </Box>
    </Tooltip>
    <StatusChip active={published} activeLabel="Опубликован" inactiveLabel="Черновик" />
  </Stack>
);
