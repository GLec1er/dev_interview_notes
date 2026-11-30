import React, { useState } from 'react';
import {
  Alert,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  Snackbar,
  Stack,
  TextField,
  Typography,
  type SelectChangeEvent,
} from '@mui/material';
import { Close as CloseIcon, Send as SendIcon } from '@mui/icons-material';
import { feedbackService } from '../services/feedbackService';
import type { FeedbackData } from '../services/feedbackService';

interface FeedbackDialogProps {
  open: boolean;
  onClose: () => void;
}

export const FeedbackDialog: React.FC<FeedbackDialogProps> = ({ open, onClose }) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [snackbar, setSnackbar] = useState<{
    open: boolean;
    message: string;
    severity: 'success' | 'error';
  }>({
    open: false,
    message: '',
    severity: 'success',
  });

  const [formData, setFormData] = useState<FeedbackData>({
    subject: '',
    message: '',
    feedbackType: 'general',
  });

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleSelectChange = (e: SelectChangeEvent) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name as string]: value,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.subject.trim() || !formData.message.trim()) {
      setError('Пожалуйста, заполните тему и сообщение');
      return;
    }

    try {
      setLoading(true);
      setError(null);

      // Сразу закрываем диалог
      handleClose();

      // Отправляем данные
      await feedbackService.sendFeedback(formData);

      // Показываем успешное уведомление
      setSnackbar({
        open: true,
        message: 'Сообщение успешно отправлено команде по развитию!',
        severity: 'success',
      });
    } catch (caught: unknown) {
      console.error('Feedback error:', caught);
      const err = caught as { response?: { data?: { detail?: string; message?: string } }; message?: string };

      setSnackbar({
        open: true,
        message:
          err?.response?.data?.detail ||
          err?.response?.data?.message ||
          err?.message ||
          'Ошибка при отправке сообщения. Попробуйте позже.',
        severity: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setFormData({
      subject: '',
      message: '',
      feedbackType: 'general',
    });
    setError(null);
    setLoading(false);
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const handleSnackbarClose = () => {
    setSnackbar((prev) => ({ ...prev, open: false }));
  };

  const isFormValid = formData.subject.trim() && formData.message.trim();

  return (
    <>
      <Dialog
        open={open}
        onClose={handleClose}
        maxWidth="sm"
        fullWidth
        disableScrollLock
        component="form"
        onSubmit={handleSubmit}
      >
        <DialogTitle
          sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', pr: 1.5 }}
        >
          Обратная связь
          <IconButton onClick={handleClose} disabled={loading} aria-label="Закрыть" edge="end">
            <CloseIcon fontSize="small" />
          </IconButton>
        </DialogTitle>

        <DialogContent>
          {error && (
            <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
              {error}
            </Alert>
          )}

          <Stack spacing={2} sx={{ mt: 1 }}>
            <FormControl fullWidth>
              <InputLabel>Тип обращения</InputLabel>
              <Select
                name="feedbackType"
                value={formData.feedbackType}
                onChange={handleSelectChange}
                label="Тип обращения"
              >
                <MenuItem value="suggestion">Предложение</MenuItem>
                <MenuItem value="bug">Ошибка или проблема</MenuItem>
                <MenuItem value="general">Общее замечание</MenuItem>
              </Select>
            </FormControl>

            <TextField
              label="Тема"
              fullWidth
              required
              name="subject"
              value={formData.subject}
              onChange={handleInputChange}
            />

            <TextField
              label="Сообщение"
              fullWidth
              required
              multiline
              rows={4}
              name="message"
              value={formData.message}
              onChange={handleInputChange}
            />

            <Typography variant="caption" color="text.secondary">
              Сообщение будет отправлено команде разработки.
            </Typography>
          </Stack>
        </DialogContent>

        <DialogActions>
          <Button variant="outlined" onClick={handleClose} disabled={loading}>
            Отмена
          </Button>
          <Button
            type="submit"
            variant="contained"
            disabled={loading || !isFormValid}
            startIcon={
              loading ? (
                <CircularProgress size={14} color="inherit" />
              ) : (
                <SendIcon sx={{ fontSize: 16 }} />
              )
            }
          >
            {loading ? 'Отправка…' : 'Отправить'}
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={snackbar.open}
        autoHideDuration={4000}
        onClose={handleSnackbarClose}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert
          onClose={handleSnackbarClose}
          severity={snackbar.severity}
          variant="filled"
          sx={{ width: '100%' }}
        >
          {snackbar.message}
        </Alert>
      </Snackbar>
    </>
  );
};
