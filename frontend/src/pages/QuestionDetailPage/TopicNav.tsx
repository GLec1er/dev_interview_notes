import { useEffect, useRef } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Skeleton, Stack, Typography } from '@mui/material';
import { CheckCircle as CheckCircleIcon } from '@mui/icons-material';
import { useQuestionList } from '../../queries/questions';
import { layout, radius, useTokens } from '../../theme/tokens';
import type { Category, Question } from '../../types';

/** Сколько вопросов темы показываем в навигаторе: с запасом больше самой крупной темы. */
const TOPIC_LIMIT = 500;

const visuallyHidden = { position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' } as const;

const DIFFICULTY_LABEL: Record<Question['difficulty'], string> = { easy: 'Лёгкий', medium: 'Средний', hard: 'Сложный' };

interface TopicNavProps {
  category: Pick<Category, 'id' | 'name' | 'slug'>;
  currentId: string;
  completed: Set<string>;
}

/**
 * Левая колонка на широком экране: все вопросы темы в том же порядке, что и «предыдущий / следующий»,
 * с отметками пройденных. Текущий вопрос прокручивается в середину списка.
 */
export const TopicNav = ({ category, currentId, completed }: TopicNavProps) => {
  const { c } = useTokens();
  const list = useQuestionList({ page: 1, limit: TOPIC_LIMIT, categoryId: category.id, sortBy: 'position', sortDir: 'asc' });
  const items = list.data?.items ?? [];
  const done = items.filter((q) => completed.has(q.id)).length;
  const scrollRef = useRef<HTMLDivElement>(null);
  const currentRef = useRef<HTMLAnchorElement>(null);

  // Прокручиваем только сам список, не окно: страница остаётся в начале вопроса.
  useEffect(() => {
    const box = scrollRef.current;
    const item = currentRef.current;
    if (!box || !item) return;
    box.scrollTop = item.offsetTop - box.clientHeight / 2 + item.clientHeight / 2;
  }, [items.length, currentId]);

  const colors: Record<Question['difficulty'], string> = { easy: c.success, medium: c.warning, hard: c.danger };

  return (
    <Box
      component="nav"
      aria-label={`Вопросы темы ${category.name}`}
      sx={{
        position: 'sticky', top: layout.headerHeight + 24, display: 'flex', flexDirection: 'column',
        maxHeight: `calc(100vh - ${layout.headerHeight + 48}px)`,
      }}
    >
      <Box sx={{ px: 1.5, pb: 1.25 }}>
        <Typography sx={{ fontSize: '0.75rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: c.textSubtle }}>
          Тема
        </Typography>
        <Box
          component={RouterLink}
          to={`/questions?category=${encodeURIComponent(category.slug)}`}
          sx={{ display: 'block', mt: 0.25, fontSize: '1rem', fontWeight: 700, color: c.text, textDecoration: 'none', '&:hover': { color: c.accent } }}
        >
          {category.name}
        </Box>
        {items.length > 0 && (
          <>
            <Typography sx={{ mt: 0.5, fontSize: '0.8125rem', color: c.textMuted }}>
              Пройдено {done} из {items.length}
            </Typography>
            <Box
              role="progressbar"
              aria-label="Пройдено в теме"
              aria-valuemin={0}
              aria-valuemax={items.length}
              aria-valuenow={done}
              sx={{ mt: 0.75, height: 4, borderRadius: 2, bgcolor: c.surface2, overflow: 'hidden' }}
            >
              <Box sx={{ width: `${(done / items.length) * 100}%`, height: '100%', bgcolor: c.success, transition: 'width 200ms ease' }} />
            </Box>
          </>
        )}
      </Box>

      <Box
        ref={scrollRef}
        sx={{
          position: 'relative', flex: 1, minHeight: 0, overflowY: 'auto', pr: 0.5,
          borderTop: `1px solid ${c.border}`, py: 1,
          scrollbarWidth: 'thin',
          // Мягкое затухание у краёв: видно, что список прокручивается дальше
          maskImage: 'linear-gradient(to bottom, transparent 0, #000 16px, #000 calc(100% - 24px), transparent 100%)',
        }}
      >
        {list.isLoading ? (
          <Stack spacing={1} sx={{ px: 1.5 }}>
            {Array.from({ length: 8 }, (_, i) => <Skeleton key={i} height={22} />)}
          </Stack>
        ) : (
          <Box component="ol" sx={{ listStyle: 'none', m: 0, p: 0 }}>
            {items.map((q, index) => {
              const current = q.id === currentId;
              const isDone = completed.has(q.id);
              return (
                <li key={q.id}>
                  <Box
                    component={RouterLink}
                    to={`/questions/${q.slug}`}
                    ref={current ? currentRef : undefined}
                    aria-current={current ? 'page' : undefined}
                    title={`${q.title} · ${DIFFICULTY_LABEL[q.difficulty]}`}
                    sx={{
                      display: 'grid', gridTemplateColumns: '20px 6px minmax(0, 1fr)', alignItems: 'start', columnGap: 1,
                      px: 1.5, py: 0.75, borderRadius: `${radius.md}px`, textDecoration: 'none',
                      fontSize: '0.8125rem', lineHeight: 1.4,
                      color: current ? c.text : isDone ? c.textSubtle : c.textMuted,
                      bgcolor: current ? c.surface2 : 'transparent',
                      fontWeight: current ? 600 : 400,
                      '&:hover': { bgcolor: c.surface2, color: c.text },
                      '&:focus-visible': { outline: `2px solid ${c.accent}`, outlineOffset: -2 },
                    }}
                  >
                    <Box component="span" aria-hidden sx={{ display: 'grid', placeItems: 'center', height: 18 }}>
                      {isDone ? (
                        <CheckCircleIcon sx={{ fontSize: 15, color: c.success }} />
                      ) : (
                        <Box
                          component="span"
                          sx={{ fontSize: '0.6875rem', fontVariantNumeric: 'tabular-nums', color: current ? c.accent : c.textSubtle }}
                        >
                          {index + 1}
                        </Box>
                      )}
                    </Box>
                    <Box
                      component="span"
                      aria-hidden
                      sx={{ width: 6, height: 6, mt: '7px', borderRadius: '50%', bgcolor: colors[q.difficulty], opacity: 0.8 }}
                    />
                    <Box component="span" sx={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                      {q.title}
                      {isDone && <Box component="span" sx={visuallyHidden}> (пройден)</Box>}
                    </Box>
                  </Box>
                </li>
              );
            })}
          </Box>
        )}
      </Box>
    </Box>
  );
};
