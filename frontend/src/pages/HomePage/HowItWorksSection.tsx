import { Box, Typography } from '@mui/material';
import {
  HowToRegOutlined as HowToRegIcon,
  FormatListBulletedOutlined as TopicsIcon,
  TrendingUpOutlined as ProgressIcon,
} from '@mui/icons-material';
import { radius, useTokens } from '../../theme/tokens';
import { Section } from '../../components/ui';

const STEPS = [
  {
    number: '01',
    icon: <HowToRegIcon />,
    title: 'Создайте аккаунт',
    text: 'Регистрация занимает меньше минуты — и весь прогресс сохраняется.',
  },
  {
    number: '02',
    icon: <TopicsIcon />,
    title: 'Выберите темы',
    text: 'Соберите план подготовки из категорий и компаний, куда целитесь.',
  },
  {
    number: '03',
    icon: <ProgressIcon />,
    title: 'Практикуйтесь',
    text: 'Отвечайте на вопросы, сверяйтесь с развёрнутыми ответами и отмечайте пройденное.',
  },
];

export const HowItWorksSection = () => {
  const { c } = useTokens();

  return (
    <Section title="Как это работает">
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' },
          gap: 2,
        }}
      >
        {STEPS.map((step) => (
          <Box
            key={step.number}
            sx={{
              p: 3,
              border: `1px solid ${c.border}`,
              borderRadius: `${radius.lg}px`,
              backgroundColor: c.surface,
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 2.5 }}>
              <Box
                sx={{
                  width: 40,
                  height: 40,
                  display: 'grid',
                  placeItems: 'center',
                  borderRadius: `${radius.md}px`,
                  border: `1px solid ${c.accentBorder}`,
                  backgroundColor: c.accentSoft,
                  color: c.accent,
                  '& svg': { fontSize: 20 },
                }}
              >
                {step.icon}
              </Box>
              <Typography sx={{ fontFamily: 'monospace', color: c.textSubtle, fontSize: '0.875rem' }}>
                {step.number}
              </Typography>
            </Box>
            <Typography variant="h6">{step.title}</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
              {step.text}
            </Typography>
          </Box>
        ))}
      </Box>
    </Section>
  );
};
