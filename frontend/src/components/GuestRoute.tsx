import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/auth-context';
import { safeReturnTo } from '../lib/returnTo';

/** Страницы входа/регистрации: авторизованного пользователя отправляем туда, откуда он пришёл. */
export const GuestRoute: React.FC = () => {
  const { isAuthenticated } = useAuth();
  const location = useLocation();

  if (isAuthenticated) {
    return <Navigate to={safeReturnTo(location.state?.returnTo)} replace />;
  }
  return <Outlet />;
};
