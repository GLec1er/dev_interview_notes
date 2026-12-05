import { useCallback, useEffect, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import { useLocation } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  ButtonBase,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  IconButton,
  Stack,
  TextField,
  Tooltip,
  Typography,
  alpha,
} from '@mui/material';
import {
  Close as CloseIcon,
  MicNoneOutlined as MicIcon,
  Send as SendIcon,
  StopRounded as StopIcon,
} from '@mui/icons-material';
import { feedbackService } from '../services/feedbackService';
import type { FeedbackType } from '../services/feedbackService';
import { radius, useTokens } from '../theme/tokens';
import { BitAvatar } from './ui/BitAvatar';
import { holdBitMood } from './ui/bitVoice';
import { appendDictation, useSpeechRecognition } from './interview/useSpeechRecognition';

interface FeedbackDialogProps {
  open: boolean;
  onClose: () => void;
}

const MESSAGE_MAX = 5000;
const DRAFT_KEY = 'feedback:draft:v1';

const TYPES: { value: FeedbackType; emoji: string; label: string; placeholder: string; starters: string[] }[] = [
  {
    value: 'suggestion',
    emoji: '💡',
    label: 'Идея',
    placeholder: 'Чего не хватает? Какую тему, функцию или удобство добавить?',
    starters: ['Не хватает вопросов по теме ', 'Было бы удобно, если бы ', 'Хочу тренироваться так: '],
  },
  {
    value: 'bug',
    emoji: '🐛',
    label: 'Что-то сломалось',
    placeholder: 'Что вы делали, что ожидали и что произошло на самом деле?',
    starters: ['Нажал(а) ', 'Страница не открывается: ', 'На телефоне '],
  },
  {
    value: 'content',
    emoji: '📝',
    label: 'Неточность в вопросе',
    placeholder: 'В каком вопросе ошибка и как правильно? Ссылка на источник очень поможет.',
    starters: ['В ответе на вопрос «', 'Устаревшая информация: ', 'Опечатка: '],
  },
  {
    value: 'general',
    emoji: '💬',
    label: 'Другое',
    placeholder: 'Поделитесь впечатлением: что нравится, что раздражает, что бы вы поменяли первым делом.',
    starters: ['Мне нравится ', 'Мешает ', 'Готовлюсь к собеседованию в '],
  },
];

const RATINGS = [
  { value: 1, emoji: '😞', label: 'Плохо' },
  { value: 2, emoji: '😕', label: 'Так себе' },
  { value: 3, emoji: '😐', label: 'Нормально' },
  { value: 4, emoji: '🙂', label: 'Хорошо' },
  { value: 5, emoji: '😍', label: 'Отлично' },
];

interface Draft {
  type: FeedbackType;
  message: string;
  rating: number | null;
}

const EMPTY: Draft = { type: 'suggestion', message: '', rating: null };

const loadDraft = (): Draft => {
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    if (!raw) return EMPTY;
    const d = JSON.parse(raw) as Partial<Draft>;
    return {
      type: TYPES.some((t) => t.value === d.type) ? (d.type as FeedbackType) : EMPTY.type,
      message: typeof d.message === 'string' ? d.message.slice(0, MESSAGE_MAX) : '',
      rating: typeof d.rating === 'number' && d.rating >= 1 && d.rating <= 5 ? d.rating : null,
    };
  } catch {
    return EMPTY;
  }
};

const saveDraft = (d: Draft | null) => {
  try {
    if (d && (d.message.trim() || d.rating)) window.localStorage.setItem(DRAFT_KEY, JSON.stringify(d));
    else window.localStorage.removeItem(DRAFT_KEY);
  } catch {
    /* приватный режим — черновик просто не сохранится */
  }
};

const errorText = (caught: unknown) => {
  const err = caught as { response?: { status?: number; data?: { detail?: unknown } } };
  if (err?.response?.status === 429) return 'Слишком часто. Подождите минуту и отправьте ещё раз — текст сохранён.';
  const detail = err?.response?.data?.detail;
  return typeof detail === 'string' ? detail : 'Не получилось отправить. Текст сохранён — попробуйте ещё раз.';
};

/**
 * Обратная связь: оценка одним касанием, тип обращения, текст или голос.
 * Черновик живёт в localStorage, пока сообщение не уйдёт; тема письма берётся из начала текста.
 */
export const FeedbackDialog = ({ open, onClose }: FeedbackDialogProps) => {
  const { c } = useTokens();
  const { pathname } = useLocation();
  const [draft, setDraft] = useState<Draft>(loadDraft);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const type = TYPES.find((t) => t.value === draft.type) ?? TYPES[0];

  const update = useCallback((patch: Partial<Draft>) => {
    setDraft((prev) => {
      const next = { ...prev, ...patch };
      saveDraft(next);
      return next;
    });
  }, []);

  const onDictated = useCallback(
    (fragment: string) => setDraft((prev) => {
      const next = { ...prev, message: appendDictation(prev.message, fragment).slice(0, MESSAGE_MAX) };
      saveDraft(next);
      return next;
    }),
    [],
  );
  const speech = useSpeechRecognition(onDictated);

  useEffect(() => {
    if (!speech.listening) return;
    return holdBitMood('listening');
  }, [speech.listening]);

  // Закрыли окно — микрофон выключается
  const { listening, stop } = speech;
  useEffect(() => {
    if (!open && listening) stop();
  }, [open, listening, stop]);

  const handleClose = () => {
    if (sending) return;
    if (speech.listening) speech.stop();
    onClose();
    // Сброс «спасибо» после анимации закрытия, чтобы окно не мигало формой
    if (sent) window.setTimeout(() => setSent(false), 200);
    setError(null);
  };

  const canSend = draft.message.trim().length > 0 && !sending;

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!canSend) return;
    if (speech.listening) speech.stop();
    setSending(true);
    setError(null);
    try {
      await feedbackService.sendFeedback({
        feedbackType: draft.type,
        message: draft.message.trim(),
        rating: draft.rating,
        page: pathname,
      });
      saveDraft(null);
      setDraft(EMPTY);
      setSent(true);
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setSending(false);
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void submit();
  };

  const insertStarter = (text: string) => {
    const msg = draft.message;
    update({ message: msg.trim() ? `${msg.replace(/\s*$/, '')}\n${text}` : text });
  };

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      maxWidth="sm"
      fullWidth
      disableScrollLock
      aria-labelledby="feedback-title"
      slotProps={{ paper: { component: 'form', onSubmit: submit, noValidate: true } as object }}
    >
      <IconButton onClick={handleClose} disabled={sending} aria-label="Закрыть" sx={{ position: 'absolute', right: 10, top: 10, zIndex: 1 }}>
        <CloseIcon fontSize="small" />
      </IconButton>

      {sent ? (
        <DialogContent sx={{ py: 5, textAlign: 'center' }}>
          <Stack alignItems="center" spacing={2}>
            <BitAvatar height={64} />
            <Typography id="feedback-title" variant="h6" component="h2">
              Спасибо! Сообщение у нас
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 380 }}>
              Читаем каждое лично. Если понадобится уточнить детали, ответим на почту, с которой вы вошли.
            </Typography>
            <Stack direction="row" spacing={1.5} sx={{ pt: 1 }}>
              <Button variant="outlined" onClick={() => setSent(false)}>
                Написать ещё
              </Button>
              <Button variant="contained" onClick={handleClose}>
                Готово
              </Button>
            </Stack>
          </Stack>
        </DialogContent>
      ) : (
        <>
          <DialogContent sx={{ pt: 3, pb: 1 }}>
            <Stack direction="row" spacing={2} alignItems="center" sx={{ pr: 4, mb: 2.5 }}>
              <Box sx={{ flexShrink: 0 }}>
                <BitAvatar height={52} />
              </Box>
              <Box>
                <Typography id="feedback-title" variant="h6" component="h2" sx={{ lineHeight: 1.3 }}>
                  Помогите сделать InterviewBox лучше
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Читаем каждое сообщение. По отзывам решаем, что делать дальше.
                </Typography>
              </Box>
            </Stack>

            {error && (
              <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
                {error}
              </Alert>
            )}

            <Typography variant="subtitle2" sx={{ mb: 1 }}>
              Как вам сервис?{' '}
              <Typography component="span" variant="caption" color="text.secondary">
                необязательно
              </Typography>
            </Typography>
            <Stack direction="row" spacing={1} role="radiogroup" aria-label="Оценка сервиса" sx={{ mb: 2.5 }}>
              {RATINGS.map((r) => {
                const on = draft.rating === r.value;
                return (
                  <Tooltip key={r.value} title={r.label} disableInteractive>
                    <ButtonBase
                      role="radio"
                      aria-checked={on}
                      aria-label={r.label}
                      onClick={() => update({ rating: on ? null : r.value })}
                      sx={{
                        flex: 1,
                        maxWidth: 64,
                        height: 48,
                        fontSize: 26,
                        borderRadius: `${radius.md}px`,
                        border: `1px solid ${on ? c.accent : c.border}`,
                        bgcolor: on ? c.accentSoft : 'transparent',
                        filter: draft.rating && !on ? 'grayscale(0.8)' : 'none',
                        opacity: draft.rating && !on ? 0.6 : 1,
                        transition: 'transform .12s ease, opacity .12s ease',
                        '&:hover': { transform: 'scale(1.08)', opacity: 1, filter: 'none' },
                        '&.Mui-focusVisible': { outline: `2px solid ${c.accent}`, outlineOffset: 2 },
                      }}
                    >
                      <span aria-hidden>{r.emoji}</span>
                    </ButtonBase>
                  </Tooltip>
                );
              })}
            </Stack>

            <Typography variant="subtitle2" sx={{ mb: 1 }}>
              О чём расскажете?
            </Typography>
            <Box role="radiogroup" aria-label="Тип обращения" sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', sm: 'repeat(4, minmax(0, 1fr))' }, gap: 1, mb: 2 }}>
              {TYPES.map((t) => {
                const on = t.value === draft.type;
                return (
                  <ButtonBase
                    key={t.value}
                    role="radio"
                    aria-checked={on}
                    aria-label={t.label}
                    onClick={() => update({ type: t.value })}
                    sx={{
                      flexDirection: 'column',
                      gap: 0.5,
                      py: 1.25,
                      px: 1,
                      borderRadius: `${radius.md}px`,
                      border: `1px solid ${on ? c.accent : c.border}`,
                      bgcolor: on ? c.accentSoft : 'transparent',
                      color: on ? c.accent : c.text,
                      '&:hover': { borderColor: on ? c.accent : c.borderStrong },
                      '&.Mui-focusVisible': { outline: `2px solid ${c.accent}`, outlineOffset: 2 },
                    }}
                  >
                    <span aria-hidden style={{ fontSize: 20, lineHeight: 1 }}>
                      {t.emoji}
                    </span>
                    <Typography variant="caption" sx={{ fontWeight: 600, lineHeight: 1.25, textAlign: 'center', color: 'inherit' }}>
                      {t.label}
                    </Typography>
                  </ButtonBase>
                );
              })}
            </Box>

            <TextField
              label="Сообщение"
              placeholder={type.placeholder}
              fullWidth
              required
              multiline
              minRows={4}
              maxRows={12}
              value={draft.message}
              onChange={(e) => update({ message: e.target.value.slice(0, MESSAGE_MAX) })}
              onKeyDown={onKeyDown}
              slotProps={{ inputLabel: { shrink: true }, formHelperText: { sx: speech.error ? { color: c.danger } : undefined } }}
              helperText={
                speech.listening ? (
                  <Box component="span" sx={{ color: c.danger }}>
                    ● Слушаю… {speech.interim && <Box component="span" sx={{ color: c.textMuted, fontStyle: 'italic' }}>{speech.interim}</Box>}
                  </Box>
                ) : (
                  speech.error ?? `${draft.message.length} / ${MESSAGE_MAX} · Ctrl+Enter — отправить`
                )
              }
            />

            <Stack direction="row" alignItems="center" spacing={1} useFlexGap sx={{ mt: 1.5, flexWrap: 'wrap', rowGap: 1 }}>
              <Tooltip
                title={
                  speech.supported
                    ? 'Говорите — текст появится в поле. Распознаёт браузер (в Chrome — сервисом Google)'
                    : 'Голосовой ввод работает в Chrome, Edge и Safari'
                }
              >
                <span>
                  <Button
                    size="small"
                    variant={speech.listening ? 'contained' : 'outlined'}
                    color={speech.listening ? 'error' : 'primary'}
                    onClick={speech.listening ? speech.stop : speech.start}
                    disabled={!speech.supported || sending}
                    startIcon={speech.listening ? <StopIcon /> : <MicIcon />}
                    aria-pressed={speech.listening}
                  >
                    {speech.listening ? 'Остановить' : 'Надиктовать'}
                  </Button>
                </span>
              </Tooltip>
              {!draft.message.trim() &&
                type.starters.map((s) => (
                  <Chip
                    key={s}
                    size="small"
                    variant="outlined"
                    label={`${s.trim()}…`}
                    onClick={() => insertStarter(s)}
                    sx={{ borderColor: c.border, color: c.textMuted, '&:hover': { bgcolor: alpha(c.text, 0.04) } }}
                  />
                ))}
            </Stack>

            <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 2 }}>
              Вместе с сообщением отправим адрес страницы ({pathname}) — так проще найти, о чём речь.
            </Typography>
          </DialogContent>

          <DialogActions sx={{ px: 3, pb: 2.5 }}>
            <Button variant="text" onClick={handleClose} disabled={sending}>
              Отмена
            </Button>
            <Button
              type="submit"
              variant="contained"
              disabled={!canSend}
              startIcon={sending ? <CircularProgress size={14} color="inherit" /> : <SendIcon sx={{ fontSize: 16 }} />}
            >
              {sending ? 'Отправляем…' : 'Отправить'}
            </Button>
          </DialogActions>
        </>
      )}
    </Dialog>
  );
};
