import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { storage } from '../lib/storage';
import { ThemeContext } from './theme-context';
import type { ThemeMode } from './theme-context';

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [mode, setMode] = useState<ThemeMode>(() => {
    const saved = storage.get('theme-mode');
    return saved === 'light' ? 'light' : 'dark';
  });

  // Сохраняем выбор темы в localStorage
  useEffect(() => {
    storage.set('theme-mode', mode);
    document.documentElement.setAttribute('data-theme', mode);
  }, [mode]);

  const toggleTheme = useCallback(() => {
    setMode((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const setTheme = useCallback((newMode: ThemeMode) => setMode(newMode), []);

  const value = useMemo(() => ({ mode, toggleTheme, setTheme }), [mode, toggleTheme, setTheme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};
