import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { CircularProgress, Box } from '@mui/material';
import { useAuth } from '../context/auth-context';

interface ProtectedRouteProps {
  children?: React.ReactNode;
  requiredRole?: 'user' | 'admin';
}

/** Работает и как обёртка (children), и как layout-маршрут (рендерит Outlet). */
export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children, requiredRole }) => {
  const { pathname, search, hash } = useLocation();
  const { isAuthenticated, isLoading, user } = useAuth();

  if (isLoading) {
    return (
      <Box display="flex" justifyContent="center" alignItems="center" minHeight="50vh">
        <CircularProgress />
      </Box>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ returnTo: pathname + search + hash }} replace />;
  }

  if (requiredRole === 'admin' && !user?.is_admin) {
    return <Navigate to="/" replace />;
  }

  return <>{children ?? <Outlet />}</>;
};
