import { useState } from 'react';
import {
  AppBar,
  Avatar,
  Box,
  Button,
  Container,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Stack,
  Toolbar,
  Typography,
  alpha,
} from '@mui/material';
import {
  AdminPanelSettingsOutlined,
  ChatBubbleOutline,
  Close,
  Logout,
  Menu as MenuIcon,
  PersonOutline,
} from '@mui/icons-material';
import { NavLink, Link as RouterLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/auth-context';
import { layout, useTokens, wideFrame } from '../../theme/tokens';
import { ThemeToggle } from '../ThemeToggle';
import { FeedbackDialog } from '../FeedbackDialog';
import { Logo } from './Logo';
import { PracticeMascot } from './PracticeMascot';
import { NAV_ITEMS, getInitials } from './nav';

export const AppHeader = () => {
  const { c } = useTokens();
  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  const fullName = [user?.first_name, user?.last_name].filter(Boolean).join(' ') || user?.email || '';
  const initials = getInitials(user?.first_name, user?.last_name, user?.email);

  const go = (to: string) => {
    setMenuAnchor(null);
    setDrawerOpen(false);
    navigate(to);
  };

  const handleLogout = async () => {
    setMenuAnchor(null);
    setDrawerOpen(false);
    await logout();
    navigate('/');
  };

  const openFeedback = () => {
    setMenuAnchor(null);
    setDrawerOpen(false);
    setFeedbackOpen(true);
  };

  const isActive = (to: string) => location.pathname === to || location.pathname.startsWith(`${to}/`);

  return (
    <>
      <AppBar
        position="sticky"
        elevation={0}
        color="transparent"
        sx={{
          top: 0,
          zIndex: (t) => t.zIndex.appBar,
          backgroundColor: alpha(c.bg, 0.94),
          backdropFilter: 'saturate(180%) blur(12px)',
          borderBottom: `1px solid ${c.border}`,
          color: 'text.primary',
        }}
      >
        <Container maxWidth={false} sx={wideFrame}>
          <Toolbar disableGutters sx={{ minHeight: { xs: layout.headerHeight }, gap: { xs: 1, md: 2, lg: 3 } }}>
            <Logo />

            <Stack component="nav" aria-label="Основная навигация" direction="row" spacing={0.5} sx={{ display: { xs: 'none', md: 'flex' }, flex: 1 }}>
              {NAV_ITEMS.map((item) => (
                <Button
                  key={item.to}
                  component={NavLink}
                  to={item.to}
                  size="small"
                  sx={{
                    color: c.textMuted,
                    px: 1.25,
                    '&:hover': { color: c.text, backgroundColor: alpha(c.text, 0.05) },
                    '&.active': { color: c.text, backgroundColor: alpha(c.text, 0.07) },
                  }}
                >
                  {item.label}
                </Button>
              ))}
            </Stack>

            <Stack direction="row" spacing={{ xs: 0.5, sm: 1 }} alignItems="center" sx={{ ml: 'auto', flexShrink: 0 }}>
              <PracticeMascot />
              <ThemeToggle />

              {isAuthenticated ? (
                <IconButton
                  onClick={(e) => setMenuAnchor(e.currentTarget)}
                  aria-label="Меню профиля"
                  aria-haspopup="menu"
                  sx={{ p: 0.5, display: { xs: 'none', md: 'inline-flex' } }}
                >
                  <Avatar src={user?.avatar_url} sx={{ width: 28, height: 28, border: `1px solid ${c.border}` }}>
                    {initials}
                  </Avatar>
                </IconButton>
              ) : (
                <Stack direction="row" spacing={1} sx={{ display: { xs: 'none', md: 'flex' } }}>
                  <Button component={RouterLink} to="/login" size="small" variant="text">
                    Войти
                  </Button>
                  <Button component={RouterLink} to="/register" size="small" variant="contained">
                    Начать бесплатно
                  </Button>
                </Stack>
              )}

              <IconButton
                onClick={() => setDrawerOpen(true)}
                aria-label="Открыть меню"
                sx={{ display: { xs: 'inline-flex', md: 'none' } }}
              >
                <MenuIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Toolbar>
        </Container>
      </AppBar>

      <Menu
        anchorEl={menuAnchor}
        open={Boolean(menuAnchor)}
        onClose={() => setMenuAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ paper: { sx: { mt: 1, minWidth: 240 } } }}
      >
        <Box sx={{ px: 1.5, py: 1 }}>
          <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
            {fullName}
          </Typography>
          <Typography variant="caption" noWrap component="div">
            {user?.email}
          </Typography>
        </Box>
        <Divider sx={{ my: 0.5 }} />
        <MenuItem onClick={() => go('/profile')}>
          <PersonOutline fontSize="small" /> Профиль
        </MenuItem>
        {user?.is_admin && (
          <MenuItem onClick={() => go('/admin')}>
            <AdminPanelSettingsOutlined fontSize="small" /> Админка
          </MenuItem>
        )}
        <MenuItem onClick={openFeedback}>
          <ChatBubbleOutline fontSize="small" /> Обратная связь
        </MenuItem>
        <Divider sx={{ my: 0.5 }} />
        <MenuItem onClick={handleLogout} sx={{ color: c.danger }}>
          <Logout fontSize="small" /> Выйти
        </MenuItem>
      </Menu>

      <Drawer
        anchor="right"
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        slotProps={{ paper: { sx: { width: 'min(320px, 86vw)', borderLeft: `1px solid ${c.border}` } } }}
      >
        <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ px: 2, height: layout.headerHeight }}>
          <Logo />
          <IconButton onClick={() => setDrawerOpen(false)} aria-label="Закрыть меню">
            <Close fontSize="small" />
          </IconButton>
        </Stack>
        <Divider />

        {isAuthenticated && (
          <Stack direction="row" spacing={1.5} alignItems="center" sx={{ px: 2, py: 2 }}>
            <Avatar src={user?.avatar_url} sx={{ width: 36, height: 36 }}>
              {initials}
            </Avatar>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                {fullName}
              </Typography>
              <Typography variant="caption" noWrap component="div">
                {user?.email}
              </Typography>
            </Box>
          </Stack>
        )}

        <List sx={{ px: 1 }}>
          {NAV_ITEMS.map(({ label, to, icon: Icon }) => (
            <ListItemButton key={to} selected={isActive(to)} onClick={() => go(to)}>
              <ListItemIcon>
                <Icon fontSize="small" />
              </ListItemIcon>
              <ListItemText primary={label} />
            </ListItemButton>
          ))}
        </List>
        <Divider sx={{ mx: 2 }} />
        <List sx={{ px: 1 }}>
          {isAuthenticated ? (
            <>
              <ListItemButton selected={isActive('/profile')} onClick={() => go('/profile')}>
                <ListItemIcon>
                  <PersonOutline fontSize="small" />
                </ListItemIcon>
                <ListItemText primary="Профиль" />
              </ListItemButton>
              {user?.is_admin && (
                <ListItemButton selected={isActive('/admin')} onClick={() => go('/admin')}>
                  <ListItemIcon>
                    <AdminPanelSettingsOutlined fontSize="small" />
                  </ListItemIcon>
                  <ListItemText primary="Админка" />
                </ListItemButton>
              )}
              <ListItemButton onClick={openFeedback}>
                <ListItemIcon>
                  <ChatBubbleOutline fontSize="small" />
                </ListItemIcon>
                <ListItemText primary="Обратная связь" />
              </ListItemButton>
              <ListItemButton onClick={handleLogout} sx={{ color: c.danger }}>
                <ListItemIcon sx={{ color: 'inherit' }}>
                  <Logout fontSize="small" />
                </ListItemIcon>
                <ListItemText primary="Выйти" />
              </ListItemButton>
            </>
          ) : (
            <Stack spacing={1} sx={{ px: 1, pt: 1 }}>
              <Button variant="contained" fullWidth onClick={() => go('/register')}>
                Начать бесплатно
              </Button>
              <Button variant="outlined" fullWidth onClick={() => go('/login')}>
                Войти
              </Button>
            </Stack>
          )}
        </List>
      </Drawer>

      <FeedbackDialog open={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
    </>
  );
};
