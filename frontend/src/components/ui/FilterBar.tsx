import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Badge, Box, Button, Drawer, Stack, Typography } from '@mui/material';
import { Tune } from '@mui/icons-material';
import { useTokens } from '../../theme/tokens';

interface FilterBarProps {
  /** Поля фильтров (Select, ToggleButtonGroup и т. п.). На мобильном показываются в нижней панели. */
  children: ReactNode;
  activeCount?: number;
  onReset?: () => void;
  /** Всегда видимая часть слева, например поиск. */
  leading?: ReactNode;
  desktopLeadingOnly?: boolean;
}

export const FilterBar = ({ children, activeCount = 0, onReset, leading, desktopLeadingOnly = false }: FilterBarProps) => {
  const { c } = useTokens();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (wasOpenRef.current && !open) triggerRef.current?.focus();
    wasOpenRef.current = open;
  }, [open]);

  return (
    <>
      <Stack direction="row" spacing={1.5} alignItems="center" sx={{ flexWrap: 'wrap', rowGap: 1.5 }}>
        {leading && <Box sx={{ flex: '1 1 0', minWidth: 0, maxWidth: 420 }}>{leading}</Box>}
        {!desktopLeadingOnly && <Stack
          direction="row"
          spacing={1.5}
          alignItems="center"
          sx={{ display: 'none', flexWrap: 'wrap', rowGap: 1.5, '@media (min-width:1024px)': { display: 'flex' } }}
        >
          {children}
          {onReset && activeCount > 0 && (
            <Button size="small" variant="text" onClick={onReset}>
              Сбросить
            </Button>
          )}
        </Stack>}
        <Badge
          badgeContent={activeCount}
          color="primary"
          sx={{ display: 'inline-flex', '@media (min-width:1024px)': { display: 'none' }, '& .MuiBadge-badge': { color: c.onAccent } }}
        >
          <Button ref={triggerRef} variant="outlined" startIcon={<Tune sx={{ fontSize: 18 }} />} onClick={() => setOpen(true)}>
            Фильтры
          </Button>
        </Badge>
      </Stack>

      <Drawer
        anchor="bottom"
        open={open}
        onClose={() => setOpen(false)}
        slotProps={{
          paper: {
            sx: {
              borderTop: `1px solid ${c.border}`,
              borderTopLeftRadius: 16,
              borderTopRightRadius: 16,
              backgroundColor: c.surface,
              maxHeight: '85vh',
            },
          },
        }}
      >
        <Box sx={{ p: 2.5 }}>
          <Box sx={{ width: 36, height: 4, borderRadius: 2, backgroundColor: c.borderStrong, mx: 'auto', mb: 2 }} />
          <Typography variant="h6" sx={{ mb: 2 }}>
            Фильтры
          </Typography>
          <Stack spacing={2} sx={{ '& .MuiFormControl-root, & .MuiToggleButtonGroup-root': { width: '100%' } }}>
            {children}
          </Stack>
          <Stack direction="row" spacing={1} sx={{ mt: 3 }}>
            {onReset && (
              <Button variant="outlined" fullWidth onClick={onReset} disabled={activeCount === 0}>
                Сбросить
              </Button>
            )}
            <Button variant="contained" fullWidth onClick={() => setOpen(false)}>
              Готово
            </Button>
          </Stack>
        </Box>
      </Drawer>
    </>
  );
};
