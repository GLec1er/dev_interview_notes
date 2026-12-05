import type { ReactNode } from 'react';
import { Accordion, AccordionDetails, Alert, AccordionSummary, Box, Button, Stack, Typography } from '@mui/material';
import {
  Add as AddIcon,
  DeleteOutline as DeleteIcon,
  EditOutlined as EditIcon,
  ExpandMore as ExpandMoreIcon,
  LightbulbOutlined as LightbulbIcon,
  VisibilityOutlined as RevealIcon,
} from '@mui/icons-material';
import { ContentRenderer } from '../../components/ContentRenderer';
import { HintCards, HintSteps } from '../../components/hints/HintLadder';
import { HINT_TITLES, hintsText, nextHintCost } from '../../components/hints/ladder';
import { EmptyState } from '../../components/ui';
import { layout, radius, useTokens } from '../../theme/tokens';
import { Kbd } from './QuestionRail';
import { ANSWER_ANCHOR, answerAnchorPrefix } from './anchors';
import type { Answer } from '../../types';
import { AdminMenu } from './AdminMenu';
import { formatDate } from './utils';

interface AnswersSectionProps {
  answers: Answer[];
  /** Запрос ответов завершился ошибкой: показываем её вместо «Пока нет ответов» */
  loadFailed?: boolean;
  onRetry?: () => void;
  expanded: number[];
  onToggle: (index: number) => void;
  isAdmin: boolean;
  onAdd: () => void;
  onEdit: (answer: Answer) => void;
  onDelete: (answerId: string) => void;
  /** Режим тренировки: ответ скрыт до нажатия «Показать ответ». */
  hidden?: boolean;
  onReveal?: () => void;
  /** Лестница подсказок перед ответом (только при скрытом ответе). */
  hints?: string[];
  hintsTaken?: number;
  onHint?: () => void;
  /** Элемент справа от заголовка «Ответ» (переключатель тренировки на узких экранах). */
  headerExtra?: ReactNode;
}

interface AnswerGateProps {
  onReveal?: () => void;
  hints: string[];
  taken: number;
  onHint?: () => void;
}

const hotkeySx = { display: { xs: 'none', md: 'inline-flex' }, ml: 1.25, '& kbd': { bgcolor: 'transparent', color: 'inherit', borderColor: 'currentColor', opacity: 0.7 } };

const AnswerGate = ({ onReveal, hints, taken, onHint }: AnswerGateProps) => {
  const { c } = useTokens();
  const left = hints.length - taken;
  return (
    <Box
      sx={{
        position: 'relative', overflow: 'hidden', px: { xs: 2.5, md: 4 }, py: { xs: 4, md: 5 }, textAlign: 'center',
        border: `1px dashed ${c.borderStrong}`, borderRadius: `${radius.xl}px`, bgcolor: c.panel,
      }}
    >
      <Box aria-hidden sx={{ position: 'absolute', inset: 0, opacity: 0.28, px: 4, pt: 3, pointerEvents: 'none', filter: 'blur(3px)' }}>
        {[92, 78, 85, 40, 88, 66].map((w, i) => (
          <Box key={i} sx={{ height: 10, width: `${w}%`, mb: 1.75, borderRadius: 5, bgcolor: c.track }} />
        ))}
      </Box>
      <Box sx={{ position: 'relative' }}>
        {hints.length > 0 && (
          <Box sx={{ mb: 2 }}>
            <HintSteps total={hints.length} taken={taken} />
          </Box>
        )}
        <Typography sx={{ fontWeight: 650, fontSize: '1.0625rem' }}>
          {taken > 0 ? 'Попробуйте ещё раз с подсказкой' : 'Сначала попробуйте ответить сами'}
        </Typography>
        <Typography variant="body2" sx={{ mt: 0.75, mb: 2.5, color: c.textMuted, maxWidth: 440, mx: 'auto' }}>
          {hints.length > 0 && taken === 0
            ? 'Проговорите ответ вслух или набросайте решение. Застряли — возьмите подсказку, прежде чем открывать разбор.'
            : 'Проговорите ответ вслух или набросайте решение, затем сверьтесь с разбором.'}
        </Typography>
        {taken > 0 && (
          <Box sx={{ mb: 2.5, maxWidth: 560, mx: 'auto' }}>
            <HintCards hints={hints} taken={taken} />
          </Box>
        )}
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.25} justifyContent="center" alignItems="stretch">
          {left > 0 && (
            <Button variant="outlined" startIcon={<LightbulbIcon />} onClick={onHint} sx={{ minHeight: 42, bgcolor: c.surface }}>
              {taken === 0 ? 'Нужна подсказка' : `Ещё подсказка: ${HINT_TITLES[taken].toLowerCase()}`}
              <Box component="span" sx={hotkeySx}>
                <Kbd>H</Kbd>
              </Box>
            </Button>
          )}
          <Button variant="contained" startIcon={<RevealIcon />} onClick={onReveal} sx={{ minHeight: 42 }}>
            Показать ответ
            <Box component="span" sx={hotkeySx}>
              <Kbd>A</Kbd>
            </Box>
          </Button>
        </Stack>
        {left > 0 && (
          <Typography variant="caption" component="p" sx={{ mt: 1.25, color: c.textMuted }}>
            {taken === 0 ? `${hintsText(hints.length)} перед ответом. ` : `Осталась ${hintsText(left)}. `}
            {nextHintCost(taken)}.
          </Typography>
        )}
      </Box>
    </Box>
  );
};

export const AnswersSection = ({
  answers,
  loadFailed,
  onRetry,
  expanded,
  onToggle,
  isAdmin,
  onAdd,
  onEdit,
  onDelete,
  hidden,
  onReveal,
  hints = [],
  hintsTaken = 0,
  onHint,
  headerExtra,
}: AnswersSectionProps) => {
  const { c } = useTokens();
  const total = answers.length;

  return (
    <Box component="section" aria-labelledby={ANSWER_ANCHOR} sx={{ mt: { xs: 5, md: 6 } }}>
      <Stack direction="row" spacing={2} alignItems="center" justifyContent="space-between" sx={{ mb: { xs: 2, md: 2.5 } }}>
        <Typography id={ANSWER_ANCHOR} variant="h4" component="h2" sx={{ scrollMarginTop: layout.headerHeight + 24, fontSize: { xs: '1.375rem', md: '1.625rem' } }}>
          {total > 1 ? `Ответы (${total})` : 'Ответ'}
        </Typography>
        <Box sx={{ flex: 1 }} />
        {headerExtra}
        {isAdmin && (
          <Stack direction="row" spacing={1} alignItems="center">
            <Button variant="outlined" size="small" startIcon={<AddIcon />} onClick={onAdd} sx={{ minHeight: 36 }}>
              Добавить ответ
            </Button>
            {total === 1 && (
              <AdminMenu
                label="Действия с ответом"
                items={[
                  { key: 'edit', label: 'Редактировать', icon: <EditIcon fontSize="small" />, onClick: () => onEdit(answers[0]) },
                  { key: 'delete', label: 'Удалить', icon: <DeleteIcon fontSize="small" />, onClick: () => onDelete(answers[0].id), danger: true, dividerBefore: true },
                ]}
              />
            )}
          </Stack>
        )}
      </Stack>

      {loadFailed ? (
        <Alert
          severity="error"
          action={
            onRetry && (
              <Button color="inherit" size="small" onClick={onRetry}>
                Повторить
              </Button>
            )
          }
        >
          Не удалось загрузить ответы. Проверьте соединение и попробуйте ещё раз.
        </Alert>
      ) : total > 0 && hidden ? (
        <AnswerGate onReveal={onReveal} hints={hints} taken={hintsTaken} onHint={onHint} />
      ) : total === 1 ? (
        <ContentRenderer blocks={answers[0].content} anchorPrefix={answerAnchorPrefix(0)} leadLabel="Коротко" />
      ) : total === 0 ? (
        <EmptyState
          compact
          icon={<LightbulbIcon />}
          title="Пока нет ответов"
          description="Ответ на этот вопрос ещё не добавлен."
        />
      ) : (
        <Stack spacing={1.5}>
          {answers.map((answer, index) => {
            const updated = formatDate(answer.updated_at);
            return (
              <Accordion key={answer.id} id={`${ANSWER_ANCHOR}-${index + 1}`} expanded={expanded.includes(index)} onChange={() => onToggle(index)} sx={{ scrollMarginTop: layout.headerHeight + 24 }}>
                <Box component="span" sx={{ display: 'flex', alignItems: 'center', pr: isAdmin ? 1 : 0 }}>
                  <AccordionSummary expandIcon={<ExpandMoreIcon />} sx={{ flex: 1, minWidth: 0 }}>
                    <Box sx={{ minWidth: 0 }}>
                      <Typography sx={{ fontWeight: 600, fontSize: '0.9375rem' }}>
                        {total > 1 ? `Решение ${index + 1}` : 'Решение'}
                      </Typography>
                      {updated && (
                        <Typography variant="caption" component="div" sx={{ color: c.textSubtle }}>
                          Обновлено {updated}
                        </Typography>
                      )}
                    </Box>
                  </AccordionSummary>
                  {isAdmin && (
                    <AdminMenu
                      label="Действия с ответом"
                      items={[
                        {
                          key: 'edit',
                          label: 'Редактировать',
                          icon: <EditIcon fontSize="small" />,
                          onClick: () => onEdit(answer),
                        },
                        {
                          key: 'delete',
                          label: 'Удалить',
                          icon: <DeleteIcon fontSize="small" />,
                          onClick: () => onDelete(answer.id),
                          danger: true,
                          dividerBefore: true,
                        },
                      ]}
                    />
                  )}
                </Box>
                <AccordionDetails sx={{ px: { xs: 2, md: 3 }, pt: 1, pb: { xs: 2, md: 3 }, minWidth: 0 }}>
                  <ContentRenderer blocks={answer.content} anchorPrefix={answerAnchorPrefix(index)} leadLabel="Коротко" />
                </AccordionDetails>
              </Accordion>
            );
          })}
        </Stack>
      )}
    </Box>
  );
};
