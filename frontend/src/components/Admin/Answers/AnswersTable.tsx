import {
  Box,
  Button,
  Chip,
  CircularProgress,
  IconButton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
} from '@mui/material';
import { Add as AddIcon, Chat as AnswerIcon, Delete as DeleteIcon, Edit as EditIcon } from '@mui/icons-material';
import { EmptyState } from '../../ui';
import { radius, useTokens } from '../../../theme/tokens';
import { plural } from '../../../utils/difficulty';
import type { Answer } from '../../../types';
import { PublishToggle } from '../Questions/PublishToggle';
import { ContentSourceChip } from '../common';
import { editHint, isContentManaged } from '../contentManaged';
import { formatAnswerDate, getContentPreview } from './utils';

interface AnswersTableProps {
  hasQuestion: boolean;
  answers: Answer[];
  isLoading: boolean;
  updatingIds: Set<string>;
  onTogglePublished: (answer: Answer) => void;
  onEdit: (answer: Answer) => void;
  onDelete: (answer: Answer) => void;
  onAdd: () => void;
}

const actionButtonSx = { width: 36, height: 36 };

export const AnswersTable = ({
  hasQuestion,
  answers,
  isLoading,
  updatingIds,
  onTogglePublished,
  onEdit,
  onDelete,
  onAdd,
}: AnswersTableProps) => {
  const { c } = useTokens();
  const showRows = hasQuestion && !isLoading && answers.length > 0;

  return (
    <Box
      sx={{
        border: `1px solid ${c.border}`,
        borderRadius: `${radius.lg}px`,
        backgroundColor: c.surface,
        overflow: 'hidden',
      }}
    >
      <TableContainer sx={{ border: 0, borderRadius: 0 }}>
        <Table size="small" sx={{ minWidth: 680 }}>
          <TableHead>
            <TableRow>
              <TableCell sx={{ width: '50%' }}>Содержание</TableCell>
              <TableCell>Блоки</TableCell>
              <TableCell>Статус</TableCell>
              <TableCell align="right">Действия</TableCell>
            </TableRow>
          </TableHead>
          {showRows && (
            <TableBody>
              {answers.map((answer) => {
                const blockCount = answer.content?.length || 0;
                const hasCode = answer.content?.some((block) => block.type === 'code');
                const managed = isContentManaged(answer);
                return (
                  <TableRow key={answer.id} hover>
                    <TableCell>
                      <Typography
                        variant="body2"
                        sx={{
                          color: c.text,
                          mb: 0.25,
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                        }}
                      >
                        {getContentPreview(answer.content)}
                      </Typography>
                      <Typography variant="caption" sx={{ color: c.textSubtle }}>
                        Обновлён: {formatAnswerDate(answer.updated_at || answer.created_at)}
                      </Typography>
                      {managed && <ContentSourceChip />}
                    </TableCell>
                    <TableCell>
                      <Stack direction="row" spacing={0.75} alignItems="center">
                        <Chip size="small" label={`${blockCount} ${plural(blockCount, ['блок', 'блока', 'блоков'])}`} />
                        {hasCode && (
                          <Chip
                            size="small"
                            label="Код"
                            sx={{ color: c.info, backgroundColor: c.infoSoft, borderColor: 'transparent' }}
                          />
                        )}
                      </Stack>
                    </TableCell>
                    <TableCell>
                      <PublishToggle
                        published={Boolean(answer.is_published)}
                        updating={updatingIds.has(answer.id)}
                        disabled={managed}
                        onToggle={() => onTogglePublished(answer)}
                      />
                    </TableCell>
                    <TableCell align="right">
                      <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                        <Tooltip title={editHint(managed, 'Редактировать')}>
                          <span>
                            <IconButton
                              aria-label="Редактировать"
                              onClick={() => onEdit(answer)}
                              disabled={managed}
                              sx={actionButtonSx}
                            >
                              <EditIcon fontSize="small" />
                            </IconButton>
                          </span>
                        </Tooltip>
                        <Tooltip title={editHint(managed, 'Удалить')}>
                          <span>
                            <IconButton
                              aria-label="Удалить"
                              onClick={() => onDelete(answer)}
                              disabled={managed}
                              sx={{ ...actionButtonSx, '&:hover': { color: c.danger, backgroundColor: c.dangerSoft } }}
                            >
                              <DeleteIcon fontSize="small" />
                            </IconButton>
                          </span>
                        </Tooltip>
                      </Stack>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          )}
        </Table>
      </TableContainer>

      {isLoading && (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
          <CircularProgress size={28} />
        </Box>
      )}

      {!isLoading && !hasQuestion && (
        <Box sx={{ p: 2 }}>
          <EmptyState
            compact
            icon={<AnswerIcon />}
            title="Выберите вопрос"
            description="Ответы привязаны к вопросу. Выберите его в списке выше."
          />
        </Box>
      )}

      {!isLoading && hasQuestion && answers.length === 0 && (
        <Box sx={{ p: 2 }}>
          <EmptyState
            compact
            icon={<AnswerIcon />}
            title="Ответов пока нет"
            description="У этого вопроса ещё нет ни одного ответа."
            action={
              <Button variant="contained" startIcon={<AddIcon />} onClick={onAdd}>
                Добавить ответ
              </Button>
            }
          />
        </Box>
      )}
    </Box>
  );
};
