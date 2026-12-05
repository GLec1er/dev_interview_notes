import { useEffect, useRef, useState } from 'react';
import { Box, Button, Stack, TextField, Typography } from '@mui/material';
import { EditOutlined, StickyNote2Outlined } from '@mui/icons-material';
import { NOTE_MAX, useNotes, useSaveNote } from '../../queries/study';
import { useTokens } from '../../theme/tokens';

const AUTOSAVE_MS = 1200;

/** Личная заметка к вопросу: видно текст, по нажатию — поле, сохраняется само (пауза в наборе, уход из поля). */
export const NoteEditor = ({ questionId }: { questionId: string }) => {
  const { c } = useTokens();
  const notes = useNotes();
  const save = useSaveNote();
  const saved = notes.byId.get(questionId) ?? '';
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const lastSent = useRef(saved);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const flush = (text: string) => {
    window.clearTimeout(timer.current);
    if (text.trim() === lastSent.current.trim()) return;
    lastSent.current = text;
    save.mutate({ id: questionId, text });
  };

  const open = () => {
    setDraft(saved);
    lastSent.current = saved;
    setEditing(true);
  };

  const close = () => {
    flush(draft);
    setEditing(false);
  };

  if (!editing) {
    return saved ? (
      <Stack direction="row" spacing={1.25} alignItems="flex-start">
        <StickyNote2Outlined fontSize="small" sx={{ color: c.accent, mt: 0.25 }} />
        <Typography variant="body2" sx={{ flex: 1, minWidth: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
          {saved}
        </Typography>
        <Button size="small" color="inherit" startIcon={<EditOutlined fontSize="small" />} onClick={open} sx={{ color: c.textMuted, flexShrink: 0 }}>
          Изменить
        </Button>
      </Stack>
    ) : (
      <Button size="small" variant="outlined" startIcon={<StickyNote2Outlined fontSize="small" />} onClick={open} disabled={!notes.isSuccess} sx={{ alignSelf: 'flex-start', color: c.textMuted, borderColor: c.border }}>
        Добавить заметку
      </Button>
    );
  }

  const status = save.isPending ? 'Сохраняю…' : save.isError ? 'Не удалось сохранить' : draft.trim() && draft.trim() === saved ? 'Сохранено' : '';

  return (
    <Box>
      <TextField
        autoFocus
        multiline
        minRows={2}
        maxRows={10}
        fullWidth
        size="small"
        label="Моя заметка"
        placeholder="Например: путаю с … · спросили на собеседовании в …"
        value={draft}
        onChange={(e) => {
          const text = e.target.value.slice(0, NOTE_MAX);
          setDraft(text);
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => flush(text), AUTOSAVE_MS);
        }}
        onBlur={() => flush(draft)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) {
            e.preventDefault();
            close();
          }
        }}
        helperText={`${status ? `${status} · ` : ''}Видна только вам · ${draft.length}/${NOTE_MAX}`}
        slotProps={{ formHelperText: { sx: { color: save.isError ? c.danger : undefined } } }}
      />
      <Stack direction="row" justifyContent="flex-end" sx={{ mt: 0.5 }}>
        <Button size="small" onClick={close}>
          Готово
        </Button>
      </Stack>
    </Box>
  );
};
