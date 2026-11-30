import {
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import type { Question } from '../../../types';
import { DifficultyChip } from '../../ui';
import { StatusChip } from '../common';

interface CompanyQuestionsDialogProps {
  open: boolean;
  companyName?: string;
  questions: Question[];
  loading: boolean;
  onClose: () => void;
}

export const CompanyQuestionsDialog = ({ open, companyName, questions, loading, onClose }: CompanyQuestionsDialogProps) => (
  <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
    <DialogTitle>Вопросы компании{companyName ? ` «${companyName}»` : ''}</DialogTitle>
    <DialogContent>
      {loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
          <CircularProgress size={24} />
        </Box>
      ) : questions.length > 0 ? (
        <TableContainer sx={{ mt: 1 }}>
          <Table size="small" sx={{ minWidth: 520 }}>
            <TableHead>
              <TableRow>
                <TableCell>Вопрос</TableCell>
                <TableCell>Сложность</TableCell>
                <TableCell>Публикация</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {questions.map((question) => (
                <TableRow key={question.id} hover>
                  <TableCell>{question.title}</TableCell>
                  <TableCell>
                    <DifficultyChip difficulty={question.difficulty} />
                  </TableCell>
                  <TableCell>
                    <StatusChip active={question.is_published} activeLabel="Опубликован" inactiveLabel="Черновик" />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      ) : (
        <Typography color="text.secondary" sx={{ py: 2 }}>
          У этой компании пока нет вопросов.
        </Typography>
      )}
    </DialogContent>
    <DialogActions>
      <Button variant="outlined" onClick={onClose}>
        Закрыть
      </Button>
    </DialogActions>
  </Dialog>
);
