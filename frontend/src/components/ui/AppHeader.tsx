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
  useScrollTrigger,
} from '@mui/material';
import {
  AdminPanelSettingsOutlined,
  CreditCardOutlined,
  ArrowForward,
  ChatBubbleOutline,
  Close,
  ExpandMore,
  Logout,
  Menu as MenuIcon,
  PersonOutline,
} from '@mui/icons-material';
import { NavLink, Link as RouterLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/auth-context';
import { layout, radius, useTokens, wideFrame } from '../../theme/tokens';
import { ThemeToggle } from '../ThemeToggle';
import { FeedbackDialog } from '../FeedbackDialog';
import { Logo } from './Logo';
import { PracticeMascot } from './PracticeMascot';
import { JOBS_NAV_ITEM, NAV_ITEMS, getInitials } from './nav';
import { hasFeature, useAccess } from '../../queries/access';
import { avatarSrc } from '../../utils/avatar';

export const AppHeader = () => {
  const { c, shadow } = useTokens();
  const scrolled = useScrollTrigger({ disableHysteresis: true, threshold: 8 });
  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  const access = useAccess().data;
  const navItems = hasFeature(access, 'jobs.feed') ? [...NAV_ITEMS, JOBS_NAV_ITEM] : NAV_ITEMS;
  const showBilling = !!access && (access.can_purchase || !!access.subscription);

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
  const menuOpen = Boolean(menuAnchor);

  const avatarSx = (size: number) => ({
    width: size, height: size, fontSize: size * 0.4, fontWeight: 700, letterSpacing: '0.02em',
    color: c.accent, backgroundColor: c.accentSoft, border: `1px solid ${c.accentBorder}`,
  });

  return (
    <>
      <AppBar
        position="sticky"
        elevation={0}
        color="transparent"
        sx={{
          top: 0,
          zIndex: (t) => t.zIndex.appBar,
          backgroundColor: alpha(c.bg, scrolled ? 0.82 : 0.96),
          backdropFilter: 'saturate(180%) blur(16px)',
          borderBottom: `1px solid ${scrolled ? c.borderStrong : c.border}`,
          boxShadow: scrolled ? shadow.sm : 'none',
          color: 'text.primary',
          transition: 'background-color .2s ease, box-shadow .2s ease, border-color .2s ease',
        }}
      >
        <Container maxWidth={false} sx={wideFrame}>
          <Toolbar
            disableGutters
            sx={{
              minHeight: { xs: layout.headerHeight },
              // три колонки: логотип и действия по краям, навигация ровно по центру
              display: 'grid', alignItems: 'center', columnGap: { xs: 1, md: 2 },
              gridTemplateColumns: { xs: '1fr auto', md: 'auto 1fr auto', xl: '1fr auto 1fr' },
            }}
          >
            <Logo />

            <Box
              component="nav"
              aria-label="Основная навигация"
              sx={{
                display: { xs: 'none', md: 'flex' }, justifySelf: { md: 'start', xl: 'center' }, alignItems: 'center',
                gap: 0.25, p: '3px', borderRadius: `${radius.md + 3}px`,
                border: `1px solid ${c.border}`, backgroundColor: alpha(c.text, 0.025),
              }}
            >
              {navItems.map(({ label, to, icon: Icon }) => (
                <Box
                  key={to}
                  component={NavLink}
                  to={to}
                  sx={{
                    display: 'inline-flex', alignItems: 'center', gap: 0.75, height: 32, px: { md: 1.25, lg: 1.5 },
                    borderRadius: `${radius.md}px`, border: '1px solid transparent',
                    color: c.textMuted, textDecoration: 'none', fontSize: '0.85rem', fontWeight: 550, whiteSpace: 'nowrap',
                    transition: 'color .15s ease, background-color .15s ease, border-color .15s ease, box-shadow .15s ease',
                    '& .nav-icon': { display: { md: 'none', lg: 'block' }, fontSize: 16, opacity: 0.6, transition: 'opacity .15s ease, color .15s ease' },
                    '&:hover': { color: c.text, backgroundColor: alpha(c.text, 0.05), '& .nav-icon': { opacity: 0.9 } },
                    '&.active': {
                      color: c.text, backgroundColor: c.surface, borderColor: c.border, boxShadow: shadow.sm,
                      '& .nav-icon': { opacity: 1, color: c.accent },
                    },
                    '&:focus-visible': { outline: 'none', boxShadow: shadow.focus },
                  }}
                >
                  <Icon className="nav-icon" aria-hidden />
                  <span>{label}</span>
                </Box>
              ))}
            </Box>

            <Stack direction="row" spacing={{ xs: 0.5, sm: 1 }} alignItems="center" sx={{ justifySelf: 'end', flexShrink: 0 }}>
              <PracticeMascot />
              <Box aria-hidden sx={{ width: '1px', height: 20, mx: 0.25, backgroundColor: c.border, display: { xs: 'none', md: 'block' } }} />
              <ThemeToggle />

              {isAuthenticated ? (
                <Button
                  onClick={(e) => setMenuAnchor(e.currentTarget)}
                  aria-label="Меню профиля"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  sx={{
                    display: { xs: 'none', md: 'inline-flex' }, minWidth: 0, gap: 0.5, pl: 0.5, pr: 0.75, py: 0.5,
                    borderRadius: `${radius.pill}px`, color: c.textMuted, border: `1px solid ${menuOpen ? c.borderStrong : c.border}`,
                    backgroundColor: menuOpen ? alpha(c.text, 0.05) : 'transparent',
                    '&:hover': { backgroundColor: alpha(c.text, 0.05), borderColor: c.borderStrong, color: c.text },
                  }}
                >
                  <Avatar src={avatarSrc(user?.avatar_url)} sx={avatarSx(28)}>
                    {initials}
                  </Avatar>
                  <ExpandMore
                    aria-hidden
                    sx={{ fontSize: 18, transition: 'transform .2s ease', transform: menuOpen ? 'rotate(180deg)' : 'none' }}
                  />
                </Button>
              ) : (
                <Stack direction="row" spacing={0.75} alignItems="center" sx={{ display: { xs: 'none', md: 'flex' } }}>
                  <Button
                    component={RouterLink}
                    to="/login"
                    size="small"
                    variant="text"
                    sx={{ height: 34, px: 1.5, color: c.textMuted, '&:hover': { color: c.text, backgroundColor: alpha(c.text, 0.05) } }}
                  >
                    Войти
                  </Button>
                  <Button
                    component={RouterLink}
                    to="/register"
                    size="small"
                    variant="contained"
                    endIcon={<ArrowForward sx={{ fontSize: '15px !important' }} />}
                    sx={{
                      height: 34, px: 1.75, whiteSpace: 'nowrap',
                      '& .MuiButton-endIcon': { transition: 'transform .15s ease' },
                      '&:hover .MuiButton-endIcon': { transform: 'translateX(2px)' },
                    }}
                  >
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
        slotProps={{
          paper: {
            sx: {
              mt: 1, minWidth: 260, maxWidth: 320, overflow: 'hidden',
              '& .MuiMenuItem-root': { gap: 1.25, mx: 0.75, borderRadius: `${radius.sm}px`, fontSize: '0.875rem' },
              '& .MuiMenuItem-root .MuiSvgIcon-root': { color: c.textSubtle },
            },
          },
        }}
      >
        <Stack
          direction="row"
          spacing={1.5}
          alignItems="center"
          sx={{
            px: 1.75, pt: 1, pb: 1.5, mt: -0.5, mb: 0.5,
            background: `linear-gradient(135deg, ${c.accentSoft}, transparent 70%)`,
            borderBottom: `1px solid ${c.border}`,
          }}
        >
          <Avatar src={avatarSrc(user?.avatar_url)} sx={avatarSx(40)}>
            {initials}
          </Avatar>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="body2" sx={{ fontWeight: 650 }} noWrap>
              {fullName}
            </Typography>
            <Typography variant="caption" noWrap component="div" sx={{ color: c.textSubtle }}>
              {user?.email}
            </Typography>
          </Box>
        </Stack>
        <MenuItem onClick={() => go('/profile')}>
          <PersonOutline fontSize="small" /> Профиль
        </MenuItem>
        {showBilling && (
          <MenuItem onClick={() => go('/billing')}>
            <CreditCardOutlined fontSize="small" /> Подписка
          </MenuItem>
        )}
        {user?.is_admin && (
          <MenuItem onClick={() => go('/admin')}>
            <AdminPanelSettingsOutlined fontSize="small" /> Админка
          </MenuItem>
        )}
        <MenuItem onClick={openFeedback}>
          <ChatBubbleOutline fontSize="small" /> Обратная связь
        </MenuItem>
        <Divider sx={{ my: 0.5 }} />
        <MenuItem onClick={handleLogout} sx={{ color: c.danger, '& .MuiSvgIcon-root': { color: 'inherit !important' } }}>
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
          <Stack
            direction="row"
            spacing={1.5}
            alignItems="center"
            sx={{ px: 2, py: 2, background: `linear-gradient(135deg, ${c.accentSoft}, transparent 70%)`, borderBottom: `1px solid ${c.border}` }}
          >
            <Avatar src={avatarSrc(user?.avatar_url)} sx={avatarSx(40)}>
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

        <List
          sx={{
            px: 1, py: 1.5,
            '& .MuiListItemButton-root': { borderRadius: `${radius.md}px`, mb: 0.25, position: 'relative' },
            '& .MuiListItemButton-root.Mui-selected': {
              backgroundColor: c.accentSoft, color: c.text,
              '& .MuiListItemIcon-root': { color: c.accent },
              '&::before': {
                content: '""', position: 'absolute', left: 0, top: 8, bottom: 8, width: 3,
                borderRadius: 3, backgroundColor: c.accent,
              },
            },
          }}
        >
          {navItems.map(({ label, to, icon: Icon }) => (
            <ListItemButton key={to} selected={isActive(to)} onClick={() => go(to)}>
              <ListItemIcon>
                <Icon fontSize="small" />
              </ListItemIcon>
              <ListItemText primary={label} />
            </ListItemButton>
          ))}
        </List>
        <Divider sx={{ mx: 2 }} />
        <List sx={{ px: 1, '& .MuiListItemButton-root': { borderRadius: `${radius.md}px`, mb: 0.25 } }}>
          {isAuthenticated ? (
            <>
              <ListItemButton selected={isActive('/profile')} onClick={() => go('/profile')}>
                <ListItemIcon>
                  <PersonOutline fontSize="small" />
                </ListItemIcon>
                <ListItemText primary="Профиль" />
              </ListItemButton>
              {showBilling && (
                <ListItemButton selected={isActive('/billing')} onClick={() => go('/billing')}>
                  <ListItemIcon>
                    <CreditCardOutlined fontSize="small" />
                  </ListItemIcon>
                  <ListItemText primary="Подписка" />
                </ListItemButton>
              )}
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
