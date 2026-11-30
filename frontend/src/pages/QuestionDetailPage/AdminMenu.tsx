import { useState } from 'react';
import type { ReactNode } from 'react';
import { Divider, IconButton, ListItemIcon, ListItemText, Menu, MenuItem, Tooltip } from '@mui/material';
import { MoreHoriz as MoreHorizIcon } from '@mui/icons-material';
import { useTokens } from '../../theme/tokens';

export interface AdminMenuItem {
  key: string;
  label: string;
  icon: ReactNode;
  onClick: () => void;
  danger?: boolean;
  dividerBefore?: boolean;
}

interface AdminMenuProps {
  label: string;
  items: AdminMenuItem[];
}

export const AdminMenu = ({ label, items }: AdminMenuProps) => {
  const { c } = useTokens();
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);

  return (
    <>
      <Tooltip title={label}>
        <IconButton
          aria-label={label}
          aria-haspopup="menu"
          onClick={(event) => setAnchorEl(event.currentTarget)}
          sx={{ width: 36, height: 36 }}
        >
          <MoreHorizIcon fontSize="small" />
        </IconButton>
      </Tooltip>
      <Menu
        anchorEl={anchorEl}
        open={Boolean(anchorEl)}
        onClose={() => setAnchorEl(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        {items.flatMap((item) => {
          const entry = (
            <MenuItem
              key={item.key}
              onClick={() => {
                setAnchorEl(null);
                item.onClick();
              }}
              sx={item.danger ? { color: c.danger } : undefined}
            >
              <ListItemIcon sx={item.danger ? { color: c.danger } : undefined}>{item.icon}</ListItemIcon>
              <ListItemText>{item.label}</ListItemText>
            </MenuItem>
          );
          return item.dividerBefore ? [<Divider key={`${item.key}-divider`} />, entry] : [entry];
        })}
      </Menu>
    </>
  );
};
