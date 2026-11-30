import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Stack,
  Switch,
  Tab,
  Tabs,
  TextField,
  Typography,
  useMediaQuery,
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { ContentEditor } from '../ContentEditor';
import { fonts, radius, useTokens } from '../../../theme/tokens';
import type { ContentBlock } from '../../../types';

interface AnswerFormDialogProps {
  open: boolean;
  isEditing: boolean;
  isLoadingDetail: boolean;
  isPublished: boolean;
  onPublishedChange: (value: boolean) => void;
  contentTab: number;
  onContentTabChange: (tab: number) => void;
  content: ContentBlock[];
  onContentChange: (content: ContentBlock[]) => void;
  jsonContent: string;
  onJsonContentChange: (value: string) => void;
  error: string | null;
  onErrorClose: () => void;
  saving: boolean;
  onClose: () => void;
  onSave: () => void;
}

export const AnswerFormDialog = ({
  open,
  isEditing,
  isLoadingDetail,
  isPublished,
  onPublishedChange,
  contentTab,
  onContentTabChange,
  content,
  onContentChange,
  jsonContent,
  onJsonContentChange,
  error,
  onErrorClose,
  saving,
  onClose,
  onSave,
}: AnswerFormDialogProps) => {
  const { c } = useTokens();
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));
  const isEmpty = contentTab === 0 ? content.length === 0 : jsonContent.trim() === '[]';

  return (
    <Dialog
      open={open}
      onClose={saving ? undefined : onClose}
      maxWidth="md"
      fullWidth
      fullScreen={fullScreen}
      slotProps={{ paper: { sx: { maxHeight: fullScreen ? undefined : '90vh' } } }}
    >
      <DialogTitle>{isEditing ? 'Редактирование ответа' : 'Новый ответ'}</DialogTitle>

      <DialogContent dividers>
        {error && (
          <Alert severity="error" onClose={onErrorClose} sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}

        {isLoadingDetail ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: 200 }}>
            <CircularProgress size={32} />
          </Box>
        ) : (
          <Stack spacing={2.5}>
            <Box
              sx={{
                p: 1.5,
                border: `1px solid ${c.border}`,
                borderRadius: `${radius.md}px`,
                backgroundColor: c.surface2,
              }}
            >
              <FormControlLabel
                control={<Switch checked={isPublished} onChange={(e) => onPublishedChange(e.target.checked)} />}
                label={
                  <Typography variant="body2" sx={{ fontWeight: 500 }}>
                    {isPublished ? 'Опубликован' : 'Черновик'}
                  </Typography>
                }
              />
              <Typography variant="caption" sx={{ display: 'block', color: c.textMuted, mt: 0.25 }}>
                {isPublished ? 'Ответ виден пользователям' : 'Ответ виден только в админке'}
              </Typography>
            </Box>

            <Box>
              <Tabs value={contentTab} onChange={(_, v: number) => onContentTabChange(v)} sx={{ mb: 2.5 }}>
                <Tab label="Визуальный редактор" />
                <Tab label="JSON" />
              </Tabs>

              {contentTab === 0 ? (
                <ContentEditor content={content} onChange={onContentChange} maxHeight="400px" />
              ) : (
                <>
                  <Alert severity="info" sx={{ mb: 2 }}>
                    Содержимое ответа в виде JSON-массива блоков. Для удобного редактирования используйте
                    визуальный редактор.
                  </Alert>
                  <TextField
                    fullWidth
                    label="Содержимое (JSON)"
                    value={jsonContent}
                    onChange={(e) => onJsonContentChange(e.target.value)}
                    multiline
                    rows={12}
                    sx={{ '& .MuiInputBase-input': { fontFamily: fonts.mono, fontSize: '0.8125rem' } }}
                  />
                </>
              )}
            </Box>
          </Stack>
        )}
      </DialogContent>

      <DialogActions>
        <Button variant="outlined" onClick={onClose} disabled={isLoadingDetail || saving}>
          Отмена
        </Button>
        <Button
          variant="contained"
          onClick={onSave}
          disabled={isLoadingDetail || isEmpty || saving}
          startIcon={saving ? <CircularProgress size={14} color="inherit" /> : undefined}
        >
          Сохранить
        </Button>
      </DialogActions>
    </Dialog>
  );
};
