import { createContext, useContext } from 'react';
import type { User } from '../types';

export interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  /** Бросает ошибку с detail `mfa_required`, если нужен код 2FA: повторите вызов с otpCode. */
  login: (email: string, password: string, otpCode?: string) => Promise<void>;
  register: (email: string, password: string, firstName: string, lastName: string) => Promise<void>;
  logout: () => Promise<void>;
  updateProfile: (firstName?: string, lastName?: string, avatarUrl?: string | null) => Promise<void>;
  error: string | null;
  clearError: () => void;
}

/** detail ответа /auth/login: пароль верный, нужен код 2FA */
export const MFA_REQUIRED = 'mfa_required';

export const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
