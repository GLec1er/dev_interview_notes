import { Box, Typography } from '@mui/material';
import { AccountTreeOutlined, ListAlt, MapOutlined, RecordVoiceOverOutlined, WorkOutline } from '@mui/icons-material';
import type { SvgIconComponent } from '@mui/icons-material';
import { useLocation } from 'react-router-dom';
import { useHome } from '../../queries/home';
import { fonts } from '../../theme/tokens';
import { plural } from '../../utils/difficulty';
import { SD_CHAPTERS } from '../../pages/SystemDesignPage/chapters';

/* Правая панель страниц входа и регистрации. Грузится лениво: она только для широких экранов,
   а список глав System Design не должен попадать в стартовый бандл. */

const ink = {
  text: '#fcf2e5',
  muted: '#d8c2ad',
  subtle: '#a8937f',
  accent: '#f1ba89',
  line: '#4a3b2e',
};

interface Feature {
  icon: SvgIconComponent;
  title: string;
  body: string;
  meta?: string;
  isNew?: boolean;
}

const useFeatures = (): Feature[] => {
  const stats = useHome().data?.stats;
  const q = stats?.questions_count;
  const companies = stats?.companies_with_questions_count;
  const sd = SD_CHAPTERS.length;
  return [
    {
      icon: ListAlt,
      title: 'Вопросы с собеседований',
      body: companies ? `Python, SQL, алгоритмы и не только — по ${companies} ${plural(companies, ['компании', 'компаниям', 'компаниям'])}` : 'Python, SQL, алгоритмы и не только — по компаниям',
      meta: q ? `${q} ${plural(q, ['вопрос', 'вопроса', 'вопросов'])}` : undefined,
    },
    { icon: RecordVoiceOverOutlined, title: 'Режим собеседования', body: 'Отвечаете своими словами, ИИ оценивает и уточняет' },
    { icon: MapOutlined, title: 'Роадмапы', body: 'Маршрут от основ до сеньорских тем, с прогрессом' },
    { icon: AccountTreeOutlined, title: 'Симулятор System Design', body: 'Схемы, которые ломаются под нагрузкой', meta: `${sd} ${plural(sd, ['глава', 'главы', 'глав'])}` },
    { icon: WorkOutline, title: 'Вакансии', body: 'Подборка под профиль, письма и трекер откликов', isNew: true },
  ];
};

export const AuthShowcase = () => {
  const features = useFeatures();
  const isLogin = useLocation().pathname.startsWith('/login');

  return (
    <Box
      sx={{
        position: 'relative', isolation: 'isolate', overflow: 'hidden', height: '100%',
        display: 'flex', flexDirection: 'column', justifyContent: 'center',
        px: { md: 6, lg: 9 }, py: 8, color: ink.text,
        background: 'radial-gradient(ellipse at 90% 105%, #6a432b 0%, #33271d 45%, #1f1b17 90%)',
        '&::before': {
          content: '""', position: 'absolute', inset: 0, zIndex: -1, pointerEvents: 'none',
          backgroundImage: 'linear-gradient(#efb5811a 1px, transparent 1px), linear-gradient(90deg, #efb5811a 1px, transparent 1px)',
          backgroundSize: '28px 28px',
          maskImage: 'radial-gradient(ellipse at 70% 30%, #000 10%, transparent 70%)',
        },
      }}
    >
      <Box sx={{ maxWidth: 500 }}>
        <Typography sx={{ fontFamily: fonts.mono, fontSize: '0.75rem', color: ink.accent, letterSpacing: '0.04em' }}>
          {isLogin ? '> продолжим с того места, где остановились' : '> один аккаунт на всю подготовку'}
        </Typography>
        <Typography
          component="p"
          sx={{ mt: 1.5, fontWeight: 700, fontSize: { md: '2rem', lg: '2.5rem' }, lineHeight: 1.08, letterSpacing: '-0.04em' }}
        >
          Вся подготовка к техсобесу —{' '}
          <Box component="span" sx={{ color: ink.accent, whiteSpace: 'nowrap' }}>
            в одном месте
          </Box>
        </Typography>

        <Box component="ul" sx={{ listStyle: 'none', m: 0, mt: 4, p: 0, borderTop: `1px solid ${ink.line}` }}>
          {features.map(({ icon: Icon, title, body, meta, isNew }) => (
            <Box
              component="li"
              key={title}
              sx={{ display: 'grid', gridTemplateColumns: '36px minmax(0, 1fr) auto', columnGap: 1.75, alignItems: 'center', py: 1.6, borderBottom: `1px solid ${ink.line}` }}
            >
              <Box sx={{ width: 36, height: 36, display: 'grid', placeItems: 'center', borderRadius: '10px', border: '1px solid #7a5238', bgcolor: '#f1ba8914', color: ink.accent }}>
                <Icon aria-hidden sx={{ fontSize: 19 }} />
              </Box>
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ fontWeight: 650, fontSize: '0.95rem', lineHeight: 1.3 }}>{title}</Typography>
                <Typography sx={{ mt: 0.25, fontSize: '0.84rem', color: ink.muted, lineHeight: 1.4 }}>{body}</Typography>
              </Box>
              {meta && <Typography sx={{ fontFamily: fonts.mono, fontSize: '0.78rem', color: ink.subtle, whiteSpace: 'nowrap' }}>{meta}</Typography>}
              {isNew && (
                <Box component="span" sx={{ px: 0.9, py: '2px', borderRadius: '999px', fontSize: '0.7rem', fontWeight: 650, color: '#2d1f15', bgcolor: ink.accent }}>
                  новое
                </Box>
              )}
            </Box>
          ))}
        </Box>

        <Typography sx={{ mt: 2.5, fontSize: '0.84rem', color: ink.subtle }}>
          Вопросы, роадмапы и симулятор System Design — бесплатно.
        </Typography>
      </Box>
    </Box>
  );
};
