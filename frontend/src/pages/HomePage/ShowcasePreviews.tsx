import { Box, Typography } from '@mui/material';
import { Check } from '@mui/icons-material';
import { fonts } from '../../theme/tokens';
import { screen, screenFrameSx } from './screen';

/* Превью разделов на главной. Это иллюстрации (aria-hidden) из реальных интерфейсов,
   а не живые данные: текст рядом с ними описывает раздел для скринридера. */

const mono = { fontFamily: fonts.mono, fontSize: '0.7rem', color: screen.subtle } as const;

const ScreenBar = ({ left, right }: { left: string; right?: string }) => (
  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1.5, py: 1, borderBottom: `1px solid ${screen.border}`, bgcolor: screen.panel, borderRadius: '13px 13px 0 0' }}>
    <Box sx={{ display: 'flex', gap: 0.5 }}>
      {[0, 1, 2].map((i) => <Box key={i} sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: screen.border }} />)}
    </Box>
    <Typography sx={{ ...mono, ml: 0.5, color: screen.muted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{left}</Typography>
    {right && <Typography sx={{ ...mono, ml: 'auto', flexShrink: 0 }}>{right}</Typography>}
  </Box>
);

/** Режим собеседования: вопрос, ответ своими словами, оценка ИИ и уточнение. */
export const InterviewPreview = () => (
  <Box aria-hidden sx={screenFrameSx}>
    <ScreenBar left="Режим собеседования · Python" right="4 / 10" />
    <Box sx={{ p: 1.5, display: 'grid', gap: 1 }}>
      <Typography sx={{ fontWeight: 650, fontSize: '0.9rem', lineHeight: 1.35 }}>Чем поток отличается от процесса в Python?</Typography>
      <Box sx={{ justifySelf: 'end', maxWidth: '88%', px: 1.25, py: 0.75, borderRadius: '10px 10px 3px 10px', bgcolor: screen.accentSoft, border: `1px solid #7a5238` }}>
        <Typography sx={{ fontSize: '0.78rem', lineHeight: 1.45, color: screen.text }}>
          Потоки делят память процесса, но из-за GIL байткод выполняет один поток за раз. Процессы изолированы…
        </Typography>
      </Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        <Box component="span" sx={{ fontFamily: fonts.mono, fontSize: '0.72rem', fontWeight: 700, px: 0.75, py: 0.25, borderRadius: '6px', color: '#1b1916', bgcolor: screen.green }}>
          ИИ · 7/10
        </Box>
        <Typography sx={{ fontSize: '0.74rem', color: screen.muted }}>Верно про GIL, не хватает примера CPU-bound задачи</Typography>
      </Box>
      <Box sx={{ px: 1.25, py: 0.75, borderRadius: '10px 10px 10px 3px', bgcolor: screen.panel, border: `1px solid ${screen.border}` }}>
        <Typography sx={{ ...mono, color: screen.accent, mb: 0.25 }}>уточнение</Typography>
        <Typography sx={{ fontSize: '0.78rem', lineHeight: 1.45 }}>А что выберете для параллельного парсинга тысячи PDF?</Typography>
      </Box>
    </Box>
  </Box>
);

const ROADMAP = [
  { title: 'Объекты, типы и изменяемость', state: 'done' },
  { title: 'Коллекции и сортировка', state: 'done' },
  { title: 'Функции, замыкания, декораторы', state: 'current', progress: 4, total: 6 },
  { title: 'Итераторы и генераторы', state: 'next' },
  { title: 'Классы и поиск атрибутов', state: 'next' },
] as const;

/** Роадмап: шаги с прогрессом, как на странице роадмапа. */
export const RoadmapPreview = () => (
  <Box aria-hidden sx={screenFrameSx}>
    <ScreenBar left="Роадмап · Python-разработчик" right="шаг 3" />
    <Box component="ol" sx={{ listStyle: 'none', m: 0, p: 1.5, display: 'grid' }}>
      {ROADMAP.map((step, i) => {
        const done = step.state === 'done';
        const current = step.state === 'current';
        return (
          <Box component="li" key={step.title} sx={{ display: 'grid', gridTemplateColumns: '22px minmax(0, 1fr)', columnGap: 1.25 }}>
            <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <Box
                sx={{
                  width: 20, height: 20, flexShrink: 0, borderRadius: '50%', display: 'grid', placeItems: 'center',
                  bgcolor: done ? screen.accent : current ? screen.accentSoft : 'transparent',
                  border: `1.5px solid ${done || current ? screen.accent : screen.borderStrong}`,
                  boxShadow: current ? `0 0 0 4px #f1ba8922` : 'none',
                }}
              >
                {done && <Check sx={{ fontSize: 13, color: '#2d1f15' }} />}
                {current && <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: screen.accent }} />}
              </Box>
              {i < ROADMAP.length - 1 && <Box sx={{ flex: 1, width: '1.5px', minHeight: 12, bgcolor: done ? screen.accent : screen.border }} />}
            </Box>
            <Box sx={{ minWidth: 0, pb: i < ROADMAP.length - 1 ? 1.25 : 0, pt: '1px' }}>
              <Typography sx={{ fontSize: '0.8rem', fontWeight: current ? 650 : 500, color: step.state === 'next' ? screen.subtle : screen.text, lineHeight: 1.35 }}>
                {step.title}
              </Typography>
              {current && (
                <Box sx={{ mt: 0.75, display: 'flex', alignItems: 'center', gap: 1 }}>
                  <Box sx={{ flex: 1, height: 4, borderRadius: 2, bgcolor: screen.border, overflow: 'hidden' }}>
                    <Box sx={{ width: `${(step.progress / step.total) * 100}%`, height: '100%', bgcolor: screen.accent }} />
                  </Box>
                  <Typography sx={mono}>{step.progress}/{step.total}</Typography>
                </Box>
              )}
            </Box>
          </Box>
        );
      })}
    </Box>
  </Box>
);

const REASONS = [
  { points: 30, label: 'python в названии' },
  { points: 15, label: 'FastAPI' },
  { points: 12, label: 'PostgreSQL' },
  { points: 8, label: 'Kafka' },
  { points: -10, label: 'нужен немецкий' },
];

const FUNNEL = [
  { label: 'Отклики', count: 24 },
  { label: 'Ответили', count: 9 },
  { label: 'Техсобес', count: 4 },
  { label: 'Оффер', count: 1 },
];

/** Вакансии: карточка с разбором score и воронка откликов. */
export const JobsPreview = () => (
  <Box aria-hidden sx={{ display: 'grid', gap: 1.25, gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'minmax(0, 1.5fr) minmax(0, 1fr)' } }}>
    <Box sx={{ ...screenFrameSx, p: 1.5 }}>
      <Box sx={{ display: 'flex', gap: 1.25 }}>
        <Box sx={{ width: 46, height: 46, flexShrink: 0, borderRadius: '9px', border: `1px solid ${screen.green}`, color: screen.green, display: 'grid', placeItems: 'center', alignContent: 'center', lineHeight: 1 }}>
          <Box component="span" sx={{ fontWeight: 700, fontSize: '1.05rem' }}>55</Box>
          <Box component="span" sx={{ fontSize: '0.56rem', mt: 0.25, opacity: 0.8 }}>score</Box>
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ ...mono, color: screen.muted }}>
            Финтех, Берлин · <Box component="span" sx={{ color: screen.accent, fontWeight: 600 }}>новая</Box>
          </Typography>
          <Typography sx={{ fontWeight: 650, fontSize: '0.9rem', lineHeight: 1.3 }}>Senior Python Engineer</Typography>
          <Typography sx={{ ...mono, mt: 0.25 }}>гибрид · релокация · €80–95k</Typography>
        </Box>
      </Box>
      <Box sx={{ mt: 1.25, p: 1, borderRadius: '9px', bgcolor: screen.panel }}>
        <Typography sx={{ fontSize: '0.7rem', color: screen.muted, mb: 0.75 }}>
          <Box component="strong" sx={{ color: screen.text }}>Почему в подборке</Box> · резюме совпадает на 78%
        </Typography>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
          {REASONS.map((r) => (
            <Box
              key={r.label}
              component="span"
              sx={{ px: 0.75, py: '1px', fontSize: '0.68rem', borderRadius: '5px', border: `1px solid ${r.points < 0 ? '#7a6234' : screen.border}`, color: r.points < 0 ? screen.amber : screen.text, bgcolor: screen.bg }}
            >
              <Box component="span" sx={{ fontWeight: 700, mr: 0.5, color: r.points < 0 ? screen.amber : screen.green }}>
                {r.points > 0 ? `+${r.points}` : r.points}
              </Box>
              {r.label}
            </Box>
          ))}
        </Box>
      </Box>
    </Box>

    <Box sx={{ ...screenFrameSx, p: 1.5, display: 'flex', flexDirection: 'column' }}>
      <Typography sx={{ fontSize: '0.76rem', fontWeight: 650, mb: 1.25 }}>Воронка откликов</Typography>
      <Box sx={{ display: 'grid', gap: 0.9, mt: 'auto' }}>
        {FUNNEL.map((s, i) => (
          <Box key={s.label}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.25 }}>
              <Typography sx={{ fontSize: '0.7rem', color: screen.muted }}>{s.label}</Typography>
              <Typography sx={{ ...mono, color: screen.text }}>{s.count}</Typography>
            </Box>
            <Box sx={{ height: 6, borderRadius: 3, bgcolor: screen.panel, overflow: 'hidden' }}>
              <Box sx={{ height: '100%', width: `${Math.max(6, (s.count / FUNNEL[0].count) * 100)}%`, borderRadius: 3, bgcolor: i === FUNNEL.length - 1 ? screen.green : screen.accent, opacity: 1 - i * 0.12 }} />
            </Box>
          </Box>
        ))}
      </Box>
    </Box>
  </Box>
);
