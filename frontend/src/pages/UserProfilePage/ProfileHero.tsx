import { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import type { ReactNode } from 'react';
import { Alert, Box, Chip, Collapse, Skeleton, Stack, Typography } from '@mui/material';
import {
  AutoAwesomeOutlined,
  CheckCircleOutline,
  EmojiEventsOutlined,
  InsightsOutlined,
  LocalFireDepartmentRounded,
} from '@mui/icons-material';
import type { User } from '../../types';
import { useActivity, useStreak } from '../../queries/study';
import { radius, useTokens } from '../../theme/tokens';
import { days } from '../../components/study/study';
import type { Badge } from '../../components/achievements/achievements';
import { AvatarUploader } from './AvatarUploader';
import { ProfileCard } from './common';
import { tabHref } from './tabs';
import type { CompletionStats } from './common';

// С числом месяц идёт в родительном падеже: «с 5 декабря 2026 г.», а не «с декабрь»
const SINCE_FMT = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

interface KpiProps {
  icon: ReactNode;
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  color?: string;
  loading?: boolean;
}

const Kpi = ({ icon, label, value, hint, color, loading }: KpiProps) => {
  const { c } = useTokens();
  return (
    <Box sx={{ p: 2, borderRadius: `${radius.md}px`, bgcolor: c.surface2, minWidth: 0 }}>
      <Stack direction="row" spacing={0.75} alignItems="center" sx={{ color: color ?? c.textMuted, '& svg': { fontSize: 18 } }}>
        {icon}
        <Typography variant="caption" sx={{ color: c.textMuted, fontWeight: 500 }}>
          {label}
        </Typography>
      </Stack>
      {loading ? (
        <Skeleton width="60%" height={34} />
      ) : (
        <Typography sx={{ mt: 0.5, fontSize: '1.5rem', fontWeight: 700, letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums', lineHeight: 1.25 }}>
          {value}
        </Typography>
      )}
      {hint && !loading && (
        <Typography variant="caption" component="div" sx={{ color: c.textSubtle, lineHeight: 1.35, mt: 0.25 }}>
          {hint}
        </Typography>
      )}
    </Box>
  );
};

interface ProfileHeroProps {
  user: User;
  stats: CompletionStats | null;
  badges: Badge[];
  badgesReady: boolean;
}

/** Шапка профиля: фото, имя и главные цифры подготовки. */
export const ProfileHero = ({ user, stats, badges, badgesReady }: ProfileHeroProps) => {
  const { c } = useTokens();
  const streak = useStreak().data;
  const activity = useActivity().data;
  const [error, setError] = useState('');
  const fullName = `${user.first_name} ${user.last_name}`.trim() || user.email;
  const earned = badges.filter((b) => b.unlocked).length;
  const since = activity?.member_since ? SINCE_FMT.format(new Date(`${activity.member_since}T00:00:00Z`)) : null;

  return (
    <ProfileCard>
      <Box
        sx={{
          display: 'grid',
          gap: { xs: 3, lg: 4 },
          gridTemplateColumns: { xs: '1fr', lg: 'minmax(300px, 380px) minmax(0, 1fr)' },
          alignItems: 'center',
        }}
      >
        <Stack direction="row" spacing={2.5} alignItems="center" sx={{ minWidth: 0 }}>
          <AvatarUploader user={user} onError={setError} />
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="h5" component="p" sx={{ fontWeight: 700, lineHeight: 1.25, overflowWrap: 'anywhere' }}>
              {fullName}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
              {user.email}
            </Typography>
            <Stack direction="row" spacing={1} useFlexGap sx={{ mt: 1.25, flexWrap: 'wrap', rowGap: 0.75 }} alignItems="center">
              {user.is_admin && (
                <Chip label="Администратор" size="small" sx={{ backgroundColor: c.accentSoft, borderColor: c.accentBorder, color: c.accent }} />
              )}
              {since && (
                <Typography variant="caption" color="text.secondary">
                  С нами с {since}
                </Typography>
              )}
            </Stack>
          </Box>
        </Stack>

        <Box
          sx={{
            display: 'grid',
            gap: 1.5,
            gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(5, minmax(0, 1fr))' },
            // Пятая плитка на телефоне — на всю ширину, а не одна в ряду
            '& > :last-of-type': { gridColumn: { xs: '1 / -1', md: 'auto' } },
          }}
        >
          <Kpi
            icon={<InsightsOutlined />}
            label="Готовность"
            color={c.accent}
            loading={!stats}
            value={`${Math.round(stats?.readiness ?? 0)}%`}
            hint="с учётом повторений"
          />
          <Kpi
            icon={<CheckCircleOutline />}
            label="Знаю"
            color={c.success}
            loading={!stats}
            value={stats ? `${stats.total_completed}` : ''}
            hint={stats ? `из ${stats.total} вопросов` : undefined}
          />
          <Kpi
            icon={<LocalFireDepartmentRounded />}
            label="Серия"
            color={streak?.active_today ? c.accent : undefined}
            loading={!streak}
            value={streak ? days(streak.streak) : ''}
            hint={streak ? `лучшая — ${days(streak.best_streak)}` : undefined}
          />
          <Kpi
            icon={<EmojiEventsOutlined />}
            label="Значки"
            color={c.warning}
            loading={!badgesReady}
            value={`${earned} из ${badges.length}`}
            hint={
              <Box component={RouterLink} to={tabHref('achievements')} sx={{ color: 'inherit' }}>
                к витрине
              </Box>
            }
          />
          <Kpi
            icon={<AutoAwesomeOutlined />}
            label="ИИ-проверки"
            color={c.info}
            loading={!activity}
            value={activity?.ai_reviews ?? 0}
            hint={activity?.ai_avg_score != null ? `средний балл ${activity.ai_avg_score.toLocaleString('ru-RU')} из 10` : 'ещё не было'}
          />
        </Box>
      </Box>
      <Collapse in={Boolean(error)} unmountOnExit>
        <Alert severity="error" onClose={() => setError('')} sx={{ mt: 2 }}>
          {error}
        </Alert>
      </Collapse>
    </ProfileCard>
  );
};
