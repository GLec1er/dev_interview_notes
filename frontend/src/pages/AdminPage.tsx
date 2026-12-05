import React, { Suspense, lazy, useCallback } from 'react';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Container,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Tab,
  Tabs,
  Typography,
  useMediaQuery,
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import {
  Business as CompaniesIcon,
  Category as CategoriesIcon,
  Chat as AnswersIcon,
  Map as RoadmapsIcon,
  MapOutlined as RoadmapItemsIcon,
  AccountTree as ArchitectureIcon,
  People as UsersIcon,
  QuestionAnswer as QuestionsIcon,
  AutoAwesomeOutlined as AIIcon,
  CreditCardOutlined as BillingIcon,
  WorkOutline as JobsIcon,
} from '@mui/icons-material';
import { useAuth } from '../context/auth-context';
import { layout, radius, useTokens, wideFrame } from '../theme/tokens';
import { PageHeader } from '../components/ui';
import { NotFoundPage } from './NotFoundPage';
import { AdminQuestions } from '../components/Admin/Questions';
import { AdminAnswers } from '../components/Admin/Answers';
import { AdminCategories } from '../components/Admin/Categories';
import { AdminCompanies } from '../components/Admin/Companies';
import { AdminUsers } from '../components/Admin/Users';
import { AdminRoadmaps } from '../components/Admin/Roadmaps';
import { AdminRoadmapItems } from '../components/Admin/RoadmapItems';
import { AdminAISettings } from '../components/Admin/AISettings';
import { AdminBilling } from '../components/Admin/Billing';

// Схема системы большая и нужна редко — отдельный чанк, чтобы не раздувать админку.
const AdminArchitecture = lazy(() =>
  import('../components/Admin/Architecture').then((m) => ({ default: m.AdminArchitecture })),
);

// Сбор вакансий нужен только админу раздела — тоже отдельным чанком.
const AdminJobs = lazy(() => import('../components/Admin/Jobs').then((m) => ({ default: m.AdminJobs })));

const LazySection: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <Suspense
    fallback={
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
        <CircularProgress size={28} />
      </Box>
    }
  >
    {children}
  </Suspense>
);

const SECTIONS = [
  { slug: 'questions', label: 'Вопросы', icon: <QuestionsIcon fontSize="small" />, content: <AdminQuestions /> },
  { slug: 'answers', label: 'Ответы', icon: <AnswersIcon fontSize="small" />, content: <AdminAnswers /> },
  { slug: 'categories', label: 'Категории', icon: <CategoriesIcon fontSize="small" />, content: <AdminCategories /> },
  { slug: 'companies', label: 'Компании', icon: <CompaniesIcon fontSize="small" />, content: <AdminCompanies /> },
  { slug: 'roadmaps', label: 'Роадмапы', icon: <RoadmapsIcon fontSize="small" />, content: <AdminRoadmaps /> },
  { slug: 'roadmap-items', label: 'Шаги роадмапов', icon: <RoadmapItemsIcon fontSize="small" />, content: <AdminRoadmapItems /> },
  { slug: 'users', label: 'Пользователи', icon: <UsersIcon fontSize="small" />, content: <AdminUsers /> },
  { slug: 'ai', label: 'ИИ-проверка', icon: <AIIcon fontSize="small" />, content: <AdminAISettings /> },
  { slug: 'billing', label: 'Подписки', icon: <BillingIcon fontSize="small" />, content: <AdminBilling /> },
  {
    slug: 'jobs',
    label: 'Сбор вакансий',
    icon: <JobsIcon fontSize="small" />,
    content: (
      <LazySection>
        <AdminJobs />
      </LazySection>
    ),
  },
  {
    slug: 'architecture',
    label: 'Схема системы',
    icon: <ArchitectureIcon fontSize="small" />,
    content: (
      <LazySection>
        <AdminArchitecture />
      </LazySection>
    ),
  },
];

export const AdminPage: React.FC = () => {
  const { user } = useAuth();
  const { c } = useTokens();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const navigate = useNavigate();
  const { section } = useParams();
  const tab = SECTIONS.findIndex((s) => s.slug === section);

  const goTo = useCallback((index: number) => navigate(`/admin/${SECTIONS[index].slug}`), [navigate]);
  const handleTabChange = useCallback((_: React.SyntheticEvent, value: number) => goTo(value), [goTo]);

  if (!user?.is_admin) {
    return (
      <Container maxWidth="sm" sx={{ py: 8 }}>
        <Alert severity="error" sx={{ mb: 3 }}>
          <Typography variant="h6" component="div">
            Доступ запрещён
          </Typography>
          <Typography variant="body2" sx={{ mt: 0.5 }}>
            У вас нет прав для просмотра этой страницы.
          </Typography>
        </Alert>
        <Button component={RouterLink} to="/" variant="outlined">
          На главную
        </Button>
      </Container>
    );
  }

  if (tab === -1) return <NotFoundPage />;

  return (
    <Container maxWidth={false} sx={{ ...wideFrame, pb: 6 }}>
      <PageHeader
        title="Админка"
        description="Управление вопросами, ответами, категориями, компаниями, роадмапами, пользователями, ИИ-проверкой, подписками и сбором вакансий."
      />

      {isMobile && (
        <Tabs
          value={tab}
          onChange={handleTabChange}
          variant="scrollable"
          scrollButtons="auto"
          allowScrollButtonsMobile
          aria-label="Разделы админки"
          sx={{ mb: 3 }}
        >
          {SECTIONS.map((section) => (
            <Tab key={section.label} icon={section.icon} iconPosition="start" label={section.label} />
          ))}
        </Tabs>
      )}

      <Box sx={{ display: 'flex', gap: 3, alignItems: 'flex-start' }}>
        {!isMobile && (
          <Box
            component="nav"
            aria-label="Разделы админки"
            sx={{
              width: 220,
              flexShrink: 0,
              position: 'sticky',
              top: layout.headerHeight + 24,
              alignSelf: 'flex-start',
              border: `1px solid ${c.border}`,
              borderRadius: `${radius.lg}px`,
              backgroundColor: c.surface,
              p: 0.5,
            }}
          >
            <List disablePadding>
              {SECTIONS.map((section, index) => (
                <ListItemButton
                  key={section.label}
                  selected={tab === index}
                  onClick={() => goTo(index)}
                  sx={{ px: 1.5, py: 1 }}
                >
                  <ListItemIcon>{section.icon}</ListItemIcon>
                  <ListItemText
                    primary={section.label}
                    slotProps={{ primary: { variant: 'body2', fontWeight: 500 } }}
                  />
                </ListItemButton>
              ))}
            </List>
          </Box>
        )}
        <Box sx={{ flex: 1, minWidth: 0 }}>{SECTIONS[tab].content}</Box>
      </Box>
    </Container>
  );
};
