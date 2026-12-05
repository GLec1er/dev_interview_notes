import { Box } from '@mui/material';
import { Outlet } from 'react-router-dom';
import { AppHeader } from '../ui/AppHeader';
import { AppFooter } from '../ui/AppFooter';
import { StudyCheers } from '../study/StudyCheers';
import { useAuth } from '../../context/auth-context';

export const AppLayout = () => {
  const { isAuthenticated } = useAuth();
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      <AppHeader />
      {isAuthenticated && <StudyCheers />}
      <Box component="main" sx={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <Outlet />
      </Box>
      <AppFooter />
    </Box>
  );
};
