import React from 'react';
import {
  Box,
  Container,
  Typography,
  IconButton,
  Button,
  Chip,
  Stack,
  alpha,
  Fade,
  Divider,
} from '@mui/material';
import {
  ChevronRight as ChevronRightIcon,
  GitHub as GitHubIcon,
  Telegram as TelegramIcon,
  Email as EmailIcon,
  QuestionAnswer as QuestionIcon,
  Category as CategoryIcon,
  School as SchoolIcon,
  Favorite as FavoriteIcon,
  Person as PersonIcon,
  AdminPanelSettings as AdminIcon,
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme as useThemeContext } from '../context/ThemeContext';
import { getGlassColors } from '../theme/glass';

interface FooterProps {
  showBackground?: boolean;
}

export const Footer: React.FC<FooterProps> = ({ showBackground = true }) => {
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuth();
  const { mode: themeMode } = useThemeContext();
  const GLASS_COLORS = getGlassColors(themeMode);

  const handleNavigation = (path: string) => {
    navigate(path);
  };

  return (
    <Fade in timeout={800}>
      <Box
        component="footer"
        sx={{
          background: showBackground ? GLASS_COLORS.surface : 'transparent',
          position: 'relative',
          overflow: 'hidden',
          mt: 4,
          py: 6,
          borderTop: '1px solid',
          borderColor: GLASS_COLORS.border,
          '&::before': {
            content: '""',
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: '100%',
            opacity: 0.3,
            pointerEvents: 'none',
          },
          '&::after': {
            content: '""',
            position: 'absolute',
            top: -50,
            left: -50,
            right: -50,
            bottom: -50,
            opacity: showBackground ? 0.5 : 0,
            zIndex: -1,
            pointerEvents: 'none',
          },
        }}
      >
        <Container maxWidth="lg" sx={{ position: 'relative', zIndex: 1 }}>
          {/* Основной контент футера */}
          <Box
            sx={{
              display: 'flex',
              flexDirection: { xs: 'column', md: 'row' },
              justifyContent: 'space-between',
              alignItems: { xs: 'flex-start', md: 'center' },
              gap: 4,
              mb: 4,
            }}
          >
            {/* Левая часть - логотип и описание */}
            <Box sx={{ flex: 1 }}>
              <Typography
                variant="h5"
                sx={{
                  fontWeight: 700,
                  color: GLASS_COLORS.textPrimary,
                  fontSize: '1.6rem',
                  cursor: 'pointer',
                  letterSpacing: '-0.02em',
                  display: 'inline-flex',
                  alignItems: 'center',
                  mb: 1.5,
                  transition: 'all 0.3s ease',
                  '&:hover': {
                    color: GLASS_COLORS.primary,
                  },
                }}
                onClick={() => handleNavigation('/')}
              >
                Interview<span style={{ color: GLASS_COLORS.primary }}>Box</span>
                <Chip
                  label="beta"
                  size="small"
                  sx={{
                    ml: 1.5,
                    fontSize: '0.7rem',
                    fontWeight: 600,
                    height: 20,
                    backgroundColor: alpha(GLASS_COLORS.primary, 0.15),
                    color: GLASS_COLORS.primary,
                    border: '1px solid',
                    borderColor: alpha(GLASS_COLORS.primary, 0.3),
                  }}
                />
              </Typography>
              <Typography
                variant="body2"
                sx={{
                  color: GLASS_COLORS.textSecondary,
                  maxWidth: '320px',
                  fontSize: '0.95rem',
                  lineHeight: 1.6,
                }}
              >
                Платформа для подготовки к техническим собеседованиям.
                Большая база вопросов с подробными ответами.
              </Typography>
            </Box>

            {/* Правая часть - навигация, соцсети и кнопка */}
            <Box
              sx={{
                display: 'flex',
                flexDirection: { xs: 'column', sm: 'row' },
                alignItems: { xs: 'flex-start', sm: 'center' },
                gap: 4,
              }}
            >
              {/* Быстрая навигация */}
              <Stack direction="row" spacing={2}>
                <IconButton
                  onClick={() => handleNavigation('/questions')}
                  size="small"
                  sx={{
                    color: GLASS_COLORS.textSecondary,
                    backgroundColor: alpha(GLASS_COLORS.background, 0.8),
                    border: '1px solid',
                    borderColor: GLASS_COLORS.border,
                    '&:hover': {
                      backgroundColor: alpha(GLASS_COLORS.primary, 0.1),
                      color: GLASS_COLORS.primary,
                      borderColor: GLASS_COLORS.primary,
                    },
                    transition: 'all 0.3s ease',
                  }}
                  title="Вопросы"
                >
                  <QuestionIcon fontSize="small" />
                </IconButton>
                
                {isAuthenticated && (
                  <>
                    <IconButton
                      onClick={() => handleNavigation('/favorites')}
                      size="small"
                      sx={{
                        color: GLASS_COLORS.textSecondary,
                        backgroundColor: alpha(GLASS_COLORS.background, 0.8),
                        border: '1px solid',
                        borderColor: GLASS_COLORS.border,
                        '&:hover': {
                          backgroundColor: alpha(GLASS_COLORS.warning, 0.1),
                          color: GLASS_COLORS.warning,
                          borderColor: GLASS_COLORS.warning,
                        },
                        transition: 'all 0.3s ease',
                      }}
                      title="Избранное"
                    >
                      <FavoriteIcon fontSize="small" />
                    </IconButton>
                    
                    <IconButton
                      onClick={() => handleNavigation('/profile')}
                      size="small"
                      sx={{
                        color: GLASS_COLORS.textSecondary,
                        backgroundColor: alpha(GLASS_COLORS.background, 0.8),
                        border: '1px solid',
                        borderColor: GLASS_COLORS.border,
                        '&:hover': {
                          backgroundColor: alpha(GLASS_COLORS.purple, 0.1),
                          color: GLASS_COLORS.purple,
                          borderColor: GLASS_COLORS.purple,
                        },
                        transition: 'all 0.3s ease',
                      }}
                      title="Профиль"
                    >
                      <PersonIcon fontSize="small" />
                    </IconButton>
                  </>
                )}
                
                {user?.is_admin && (
                  <IconButton
                    onClick={() => handleNavigation('/admin')}
                    size="small"
                    sx={{
                      color: GLASS_COLORS.textSecondary,
                      backgroundColor: alpha(GLASS_COLORS.background, 0.8),
                      border: '1px solid',
                      borderColor: GLASS_COLORS.border,
                      '&:hover': {
                        backgroundColor: alpha(GLASS_COLORS.success, 0.1),
                        color: GLASS_COLORS.success,
                        borderColor: GLASS_COLORS.success,
                      },
                      transition: 'all 0.3s ease',
                    }}
                    title="Админ-панель"
                  >
                    <AdminIcon fontSize="small" />
                  </IconButton>
                )}
              </Stack>

              {/* Социальные сети */}
              <Stack direction="row" spacing={1}>
                <IconButton
                  component="a"
                  href="https://github.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  size="small"
                  sx={{
                    color: GLASS_COLORS.textPrimary,
                    backgroundColor: alpha(GLASS_COLORS.background, 0.8),
                    border: '1px solid',
                    borderColor: GLASS_COLORS.border,
                    borderRadius: '50%',
                    width: 36,
                    height: 36,
                    transition: 'all 0.3s ease',
                    '&:hover': {
                      backgroundColor: GLASS_COLORS.primary,
                      color: '#FFFFFF',
                      borderColor: GLASS_COLORS.primary,
                    },
                  }}
                >
                  <GitHubIcon fontSize="small" />
                </IconButton>

                <IconButton
                  component="a"
                  href="https://t.me/sandbox_devv"
                  target="_blank"
                  rel="noopener noreferrer"
                  size="small"
                  sx={{
                    color: GLASS_COLORS.textPrimary,
                    backgroundColor: alpha(GLASS_COLORS.background, 0.8),
                    border: '1px solid',
                    borderColor: GLASS_COLORS.border,
                    borderRadius: '50%',
                    width: 36,
                    height: 36,
                    transition: 'all 0.3s ease',
                    '&:hover': {
                      backgroundColor: GLASS_COLORS.info,
                      color: '#FFFFFF',
                      borderColor: GLASS_COLORS.info,
                    },
                  }}
                >
                  <TelegramIcon fontSize="small" />
                </IconButton>

                {/* <IconButton
                  component="a"
                  href="mailto:support@interviewbox.com"
                  size="small"
                  sx={{
                    color: GLASS_COLORS.textPrimary,
                    backgroundColor: alpha(GLASS_COLORS.background, 0.8),
                    border: '1px solid',
                    borderColor: GLASS_COLORS.border,
                    borderRadius: '50%',
                    width: 36,
                    height: 36,
                    transition: 'all 0.3s ease',
                    '&:hover': {
                      backgroundColor: GLASS_COLORS.secondary,
                      color: '#FFFFFF',
                      borderColor: GLASS_COLORS.secondary,
                    },
                  }}
                >
                  <EmailIcon fontSize="small" />
                </IconButton> */}
              </Stack>

              {/* Кнопка действия */}
              <Button
                variant="contained"
                size="small"
                endIcon={<ChevronRightIcon sx={{ fontSize: 16 }} />}
                onClick={() => handleNavigation('/questions')}
                sx={{
                  background: GLASS_COLORS.primary,
                  borderRadius: '12px',
                  fontWeight: 600,
                  fontSize: '0.9rem',
                  px: 3,
                  py: 1,
                  border: '1px solid',
                  borderColor: alpha('#FFFFFF', 0.3),
                  transition: 'all 0.3s ease',
                  '&:hover': {
                    background: alpha(GLASS_COLORS.primary, 0.9),
                  },
                }}
              >
                Практиковаться
              </Button>
            </Box>
          </Box>

          {/* Разделитель */}
          <Divider sx={{ 
            borderColor: GLASS_COLORS.border,
            my: 3,
          }} />

          {/* Нижняя часть с копирайтом и версией */}
          <Box
            sx={{
              display: 'flex',
              flexDirection: { xs: 'column', sm: 'row' },
              justifyContent: 'space-between',
              alignItems: { xs: 'flex-start', sm: 'center' },
              gap: 2,
            }}
          >
            <Typography
              variant="body2"
              sx={{
                color: alpha(GLASS_COLORS.textSecondary, 0.7),
                fontSize: '0.85rem',
              }}
            >
              © 2026 InterviewBox. Все права защищены.
            </Typography>
            
            <Box sx={{ display: 'flex', gap: 3 }}>
              <Typography
                variant="caption"
                sx={{
                  color: alpha(GLASS_COLORS.textSecondary, 0.5),
                  fontSize: '0.75rem',
                  cursor: 'pointer',
                  transition: 'color 0.2s ease',
                  '&:hover': {
                    color: GLASS_COLORS.primary,
                  },
                }}
                onClick={() => handleNavigation('/terms')}
              >
                Условия использования
              </Typography>
              <Typography
                variant="caption"
                sx={{
                  color: alpha(GLASS_COLORS.textSecondary, 0.5),
                  fontSize: '0.75rem',
                  cursor: 'pointer',
                  transition: 'color 0.2s ease',
                  '&:hover': {
                    color: GLASS_COLORS.primary,
                  },
                }}
                onClick={() => handleNavigation('/privacy')}
              >
                Политика конфиденциальности
              </Typography>
              <Typography
                variant="caption"
                sx={{
                  color: alpha(GLASS_COLORS.textSecondary, 0.5),
                  fontSize: '0.75rem',
                }}
              >
                v1.0.0
              </Typography>
            </Box>
          </Box>
        </Container>
      </Box>
    </Fade>
  );
};