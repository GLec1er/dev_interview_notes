import React, { useCallback, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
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
  People as UsersIcon,
  QuestionAnswer as QuestionsIcon,
} from '@mui/icons-material';
import { useAuth } from '../context/auth-context';
import { layout, radius, useTokens } from '../theme/tokens';
import { PageHeader } from '../components/ui';
import { AdminQuestions } from '../components/Admin/Questions';
import { AdminAnswers } from '../components/Admin/Answers';
import { AdminCategories } from '../components/Admin/Categories';
import { AdminCompanies } from '../components/Admin/Companies';
import { AdminUsers } from '../components/Admin/Users';
import { AdminRoadmaps } from '../components/Admin/Roadmaps';
import { AdminRoadmapItems } from '../components/Admin/RoadmapItems';

const SECTIONS = [
  { label: 'Вопросы', icon: <QuestionsIcon fontSize="small" />, content: <AdminQuestions /> },
  { label: 'Ответы', icon: <AnswersIcon fontSize="small" />, content: <AdminAnswers /> },
  { label: 'Категории', icon: <CategoriesIcon fontSize="small" />, content: <AdminCategories /> },
  { label: 'Компании', icon: <CompaniesIcon fontSize="small" />, content: <AdminCompanies /> },
  { label: 'Роадмапы', icon: <RoadmapsIcon fontSize="small" />, content: <AdminRoadmaps /> },
  { label: 'Шаги роадмапов', icon: <RoadmapItemsIcon fontSize="small" />, content: <AdminRoadmapItems /> },
  { label: 'Пользователи', icon: <UsersIcon fontSize="small" />, content: <AdminUsers /> },
];

export const AdminPage: React.FC = () => {
  const { user } = useAuth();
  const { c } = useTokens();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const [tab, setTab] = useState(0);

  const handleTabChange = useCallback((_: React.SyntheticEvent, value: number) => {
    setTab(value);
  }, []);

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

  return (
    <Container maxWidth="lg" sx={{ pb: 6 }}>
      <PageHeader
        title="Админка"
        description="Управление вопросами, ответами, категориями, компаниями, роадмапами и пользователями."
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
                  onClick={() => setTab(index)}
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
