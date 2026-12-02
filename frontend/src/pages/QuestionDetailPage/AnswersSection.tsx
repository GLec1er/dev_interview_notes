import { Accordion, AccordionDetails, Alert, AccordionSummary, Box, Button, Stack, Typography } from '@mui/material';
import {
  Add as AddIcon,
  DeleteOutline as DeleteIcon,
  EditOutlined as EditIcon,
  ExpandMore as ExpandMoreIcon,
  LightbulbOutlined as LightbulbIcon,
} from '@mui/icons-material';
import { ContentRenderer } from '../../components/ContentRenderer';
import { EmptyState } from '../../components/ui';
import { useTokens } from '../../theme/tokens';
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
}

export const AnswersSection = ({ answers, loadFailed, onRetry, expanded, onToggle, isAdmin, onAdd, onEdit, onDelete }: AnswersSectionProps) => {
  const { c } = useTokens();
  const total = answers.length;

  return (
    <Box component="section" sx={{ mt: { xs: 5, md: 6 }, pt: { xs: 4, md: 5 }, borderTop: `1px solid ${c.border}` }}>
      <Stack direction="row" spacing={2} alignItems="center" justifyContent="space-between" sx={{ mb: 2 }}>
        <Typography variant="h5" component="h2">
          {total > 1 ? `Ответы (${total})` : 'Ответ'}
        </Typography>
        {isAdmin && (
          <Button variant="outlined" size="small" startIcon={<AddIcon />} onClick={onAdd} sx={{ minHeight: 36 }}>
            Добавить ответ
          </Button>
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
              <Accordion key={answer.id} expanded={expanded.includes(index)} onChange={() => onToggle(index)}>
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
                  <ContentRenderer blocks={answer.content} />
                </AccordionDetails>
              </Accordion>
            );
          })}
        </Stack>
      )}
    </Box>
  );
};
