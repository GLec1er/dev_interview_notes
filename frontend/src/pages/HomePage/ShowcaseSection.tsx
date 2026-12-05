import type { ReactNode } from 'react';
import { Box, Button, Typography } from '@mui/material';
import type { SxProps, Theme } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { AccountTreeOutlined, ArrowForward, MapOutlined, RecordVoiceOverOutlined, WorkOutline } from '@mui/icons-material';
import type { SvgIconComponent } from '@mui/icons-material';
import { fonts, useTokens } from '../../theme/tokens';
import { hasFeature, useAccess } from '../../queries/access';
import { plural } from '../../utils/difficulty';
import { SD_CHAPTERS } from '../SystemDesignPage/chapters';
import { SdMiniLab } from './SdMiniLab';
import { InterviewPreview, JobsPreview, RoadmapPreview } from './ShowcasePreviews';

/** Главы, которые узнают с первого взгляда; остальные — счётчиком. */
const FEATURED_CHAPTERS = ['Google Maps', 'Payment System', 'Stock Exchange', 'RAG Assistant', 'Messenger'];

interface TileProps {
  id: string;
  icon: SvgIconComponent;
  kicker: string;
  title: string;
  badge?: string;
  children: ReactNode;
  visual: ReactNode;
  action?: ReactNode;
  sx?: SxProps<Theme>;
}

const Tile = ({ id, icon: Icon, kicker, title, badge, children, visual, action, sx }: TileProps) => {
  const { c, mode } = useTokens();
  return (
    <Box
      component="article"
      aria-labelledby={id}
      sx={[
        {
          minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2.5, p: { xs: 2, sm: 3 },
          border: `1px solid ${c.border}`, borderRadius: '20px', bgcolor: c.surface,
          backgroundImage: mode === 'dark' ? 'linear-gradient(160deg, #1c1814, transparent 55%)' : 'linear-gradient(160deg, #fbf3e8, transparent 55%)',
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      <Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.25 }}>
          <Icon aria-hidden sx={{ fontSize: 18, color: c.accent }} />
          <Typography component="span" sx={{ fontFamily: fonts.mono, fontSize: '0.74rem', letterSpacing: '0.02em', color: c.textMuted }}>
            {kicker}
          </Typography>
          {badge && (
            <Box
              component="span"
              sx={{ ml: 'auto', px: 0.9, py: '2px', borderRadius: '999px', fontSize: '0.7rem', fontWeight: 650, color: c.accent, bgcolor: c.accentSoft, border: `1px solid ${c.accentBorder}`, whiteSpace: 'nowrap' }}
            >
              {badge}
            </Box>
          )}
        </Box>
        <Typography id={id} component="h3" sx={{ fontWeight: 700, fontSize: { xs: '1.2rem', md: '1.4rem' }, lineHeight: 1.2, letterSpacing: '-0.02em' }}>
          {title}
        </Typography>
        <Typography color="text.secondary" sx={{ mt: 1, maxWidth: '58ch', fontSize: '0.95rem', lineHeight: 1.6 }}>
          {children}
        </Typography>
      </Box>
      <Box sx={{ mt: 'auto', minWidth: 0 }}>{visual}</Box>
      {action && <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.5 }}>{action}</Box>}
    </Box>
  );
};

const TileLink = ({ to, children }: { to: string; children: ReactNode }) => (
  <Button component={RouterLink} to={to} endIcon={<ArrowForward sx={{ fontSize: 16 }} />} sx={{ ml: -1, minHeight: 40 }}>
    {children}
  </Button>
);

/** Кнопка вакансий зависит от доступа: раздел платный и пока открыт не всем. */
const JobsAction = () => {
  const access = useAccess();
  if (hasFeature(access.data, 'jobs.feed')) return <TileLink to="/jobs">Открыть вакансии</TileLink>;
  if (access.data?.can_purchase) return <TileLink to="/billing">Посмотреть тариф</TileLink>;
  // Раздел пока открыт не всем: ставим подпись той же высоты, что кнопки соседних плиток
  return (
    <Typography variant="body2" color="text.secondary" sx={{ minHeight: 40, display: 'flex', alignItems: 'center' }}>
      Скоро — по подписке
    </Typography>
  );
};

export const ShowcaseSection = () => {
  const { c } = useTokens();
  const featured = SD_CHAPTERS.filter((ch) => FEATURED_CHAPTERS.includes(ch.title));
  const rest = SD_CHAPTERS.length - featured.length;

  return (
    <Box component="section" aria-labelledby="showcase-heading" sx={{ pt: { xs: 6, md: 9 }, pb: { xs: 1, md: 2 } }}>
      <Box sx={{ mb: { xs: 3, md: 4 }, maxWidth: 760 }}>
        <Typography id="showcase-heading" variant="h2">
          От первого вопроса до оффера
        </Typography>
        <Typography color="text.secondary" sx={{ mt: 1.5, fontSize: { xs: '1rem', md: '1.08rem' }, lineHeight: 1.6 }}>
          Разбираете вопросы и отвечаете как на интервью, идёте по роадмапу, проектируете системы под нагрузкой —
          и откликаетесь на вакансии, когда готовы.
        </Typography>
      </Box>

      <Box
        sx={{
          display: 'grid', gap: { xs: 1.5, md: 2 },
          gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(12, minmax(0, 1fr))' },
        }}
      >
        <Tile
          id="showcase-interview"
          icon={RecordVoiceOverOutlined}
          kicker="Режим собеседования"
          title="Отвечаете своими словами, а не листаете карточки"
          visual={<InterviewPreview />}
          action={<TileLink to="/companies">Выбрать компанию</TileLink>}
          sx={{ gridColumn: { lg: '1 / span 5' }, gridRow: { lg: 1 } }}
        >
          Вопросы конкретной компании идут по порядку, как на настоящем интервью. ИИ оценивает ответ и задаёт уточняющий
          вопрос — там, где обычно и сыплются.
        </Tile>

        <Tile
          id="showcase-roadmap"
          icon={MapOutlined}
          kicker="Роадмапы"
          title="Маршрут вместо хаоса"
          visual={<RoadmapPreview />}
          action={<TileLink to="/roadmap">Открыть роадмапы</TileLink>}
          sx={{ gridColumn: { lg: '8 / span 5' }, gridRow: { lg: 2 } }}
        >
          Python, SQL, алгоритмы, инфраструктура, API и data engineering — от основ до тем, которые спрашивают у сеньоров.
          Прогресс по каждому шагу сохраняется.
        </Tile>

        <Tile
          id="showcase-sd"
          icon={AccountTreeOutlined}
          kicker="System Design"
          title="Симулятор, в котором системы ломаются под нагрузкой"
          badge="Без регистрации"
          visual={<SdMiniLab />}
          action={
            <>
              <TileLink to="/system-design">Открыть симулятор</TileLink>
              <Box component="ul" aria-label="Некоторые главы" sx={{ listStyle: 'none', m: 0, p: 0, display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
                {featured.map((ch) => (
                  <Box
                    key={ch.dir}
                    component="li"
                    sx={{ px: 0.9, py: '3px', borderRadius: '7px', fontSize: '0.74rem', color: c.textMuted, border: `1px solid ${c.border}` }}
                  >
                    {ch.title}
                  </Box>
                ))}
                {rest > 0 && (
                  <Box component="li" sx={{ px: 0.5, py: '3px', fontSize: '0.74rem', fontFamily: fonts.mono, color: c.textSubtle }}>
                    +{rest}
                  </Box>
                )}
              </Box>
            </>
          }
          sx={{ gridColumn: { md: '1 / -1', lg: '6 / span 7' }, gridRow: { lg: 1 } }}
        >
          {SD_CHAPTERS.length} {plural(SD_CHAPTERS.length, ['глава', 'главы', 'глав'])}, каждая проходит путь как на интервью:
          требования, оценка нагрузки, API и данные, схема, углубление. Попробуйте прямо здесь — поднимите нагрузку
          и найдите узкое место.
        </Tile>

        <Tile
          id="showcase-jobs"
          icon={WorkOutline}
          kicker="Вакансии"
          title="Подборка вакансий, которая объясняет себя"
          badge="Новое"
          visual={<JobsPreview />}
          action={<JobsAction />}
          sx={{ gridColumn: { md: '1 / -1', lg: '1 / span 7' }, gridRow: { lg: 2 } }}
        >
          Сервер сам собирает вакансии с карьерных сайтов компаний, оценивает их под ваш профиль и показывает, за что
          начислен каждый балл. Резюме под вакансию, сопроводительное письмо и трекер этапов — в одном месте.
        </Tile>
      </Box>
    </Box>
  );
};
