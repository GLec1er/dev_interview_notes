import { Box } from '@mui/material';
import { Outlet } from 'react-router-dom';
import { AppHeader } from '../ui/AppHeader';
import { AppFooter } from '../ui/AppFooter';

export const AppLayout = () => {
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      <AppHeader />
      <Box component="main" sx={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <Outlet />
      </Box>
      <AppFooter />
    </Box>
  );
};
