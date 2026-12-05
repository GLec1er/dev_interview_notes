import { useState, type FormEvent } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Chip,
  Collapse,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Skeleton,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { Add, DeleteOutline, OpenInNew, TimelineOutlined } from '@mui/icons-material';
import { ConfirmDialog, EmptyState } from '../../components/ui';
import { radius, useTokens } from '../../theme/tokens';
import { useAddApplication, useApplications, useDeleteApplication, useUpdateApplication } from '../../queries/jobs';
import type { Application, ApplicationPatch, Stage } from '../../types/jobs';
import { errorText } from '../BillingPage/format';
import { STAGES, STAGE_LABEL, dateTime, todayIso } from './format';
import { Funnel } from './Funnel';

type View = 'active' | 'closed' | 'all';

const Row = ({ item }: { item: Application }) => {
  const { c } = useTokens();
  const update = useUpdateApplication();
  const remove = useDeleteApplication();
  const [notes, setNotes] = useState(item.notes);
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const today = todayIso();
  const due = !!item.next_contact_on && item.next_contact_on <= today;
  const save = (data: ApplicationPatch) => update.mutate({ id: item.id, data });

  return (
    <Box component="article" aria-label={item.title} sx={{ p: 2, border: `1px solid ${due ? c.accent : c.border}`, borderRadius: `${radius.lg}px`, backgroundColor: c.surface }}>
      <Stack direction={{ xs: 'column', lg: 'row' }} spacing={2} justifyContent="space-between">
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography variant="caption" color="text.secondary">
            {item.company}
            {item.posting_closed && ' · вакансия закрыта'}
          </Typography>
          <Stack direction="row" spacing={0.5} alignItems="center">
            <Typography
              variant="subtitle1"
              sx={{ fontWeight: 650, overflowWrap: 'anywhere', color: 'text.primary', textDecoration: 'none' }}
              {...(item.posting_id ? { component: RouterLink, to: `/jobs/postings/${item.posting_id}` } : {})}
            >
              {item.title}
            </Typography>
            <Button size="small" sx={{ minWidth: 0 }} href={item.url} target="_blank" rel="noopener noreferrer" aria-label="Открыть вакансию на сайте">
              <OpenInNew fontSize="small" />
            </Button>
          </Stack>
          {due && <Chip size="small" color="warning" label={item.next_contact_on === today ? 'Связаться сегодня' : 'Контакт просрочен'} sx={{ mt: 0.5 }} />}
        </Box>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }} sx={{ flexShrink: 0 }}>
          <FormControl size="small" sx={{ minWidth: 170 }}>
            <InputLabel id={`stage-${item.id}`}>Этап</InputLabel>
            <Select labelId={`stage-${item.id}`} label="Этап" value={item.stage} disabled={update.isPending} onChange={(e) => save({ stage: e.target.value as Stage })}>
              {STAGES.map((s) => (
                <MenuItem key={s.value} value={s.value}>
                  {s.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <TextField
            size="small"
            type="date"
            label="Отклик"
            value={item.applied_on ?? ''}
            onChange={(e) => save({ applied_on: e.target.value || null })}
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <TextField
            size="small"
            type="date"
            label="Следующий контакт"
            value={item.next_contact_on ?? ''}
            onChange={(e) => save({ next_contact_on: e.target.value || null })}
            slotProps={{ inputLabel: { shrink: true } }}
          />
        </Stack>
      </Stack>
      <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
        <Button size="small" onClick={() => setOpen((v) => !v)}>
          {open ? 'Скрыть заметки' : item.notes ? 'Заметки' : 'Добавить заметку'}
        </Button>
        <Button size="small" color="inherit" startIcon={<DeleteOutline fontSize="small" />} onClick={() => setConfirm(true)}>
          Удалить
        </Button>
      </Stack>
      <Collapse in={open} unmountOnExit>
        <Stack spacing={1} sx={{ mt: 1 }}>
          <TextField
            multiline
            minRows={2}
            size="small"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Контакты, договорённости, вопросы с интервью"
            slotProps={{ htmlInput: { maxLength: 10000, 'aria-label': 'Заметки' } }}
          />
          <Box>
            <Button size="small" variant="outlined" disabled={notes === item.notes || update.isPending} onClick={() => save({ notes })}>
              Сохранить заметку
            </Button>
          </Box>
          <Typography variant="caption" color="text.secondary">
            История: {item.history.map((h) => `${STAGE_LABEL[h.stage]} (${dateTime(h.at)})`).join(' → ')}
          </Typography>
        </Stack>
      </Collapse>
      {update.isError && (
        <Typography role="alert" variant="body2" color="error" sx={{ mt: 1 }}>
          {errorText(update.error, 'Не удалось сохранить')}
        </Typography>
      )}
      <ConfirmDialog
        open={confirm}
        title="Удалить запись из трекера?"
        description={`«${item.title}» — ${item.company}. История этапов и заметки пропадут.`}
        confirmText="Удалить"
        loading={remove.isPending}
        onConfirm={() => remove.mutate(item.id, { onSettled: () => setConfirm(false) })}
        onClose={() => setConfirm(false)}
      />
    </Box>
  );
};

const ManualForm = ({ onDone }: { onDone: () => void }) => {
  const add = useAddApplication();
  const [url, setUrl] = useState('');
  const [company, setCompany] = useState('');
  const [title, setTitle] = useState('');
  const valid = /^https?:\/\/\S+$/.test(url.trim()) && !!company.trim() && !!title.trim();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    add.mutate({ url: url.trim(), company: company.trim(), title: title.trim(), stage: 'applied' }, { onSuccess: onDone });
  };
  return (
    <Box component="form" onSubmit={submit}>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5}>
        <TextField size="small" label="Ссылка на вакансию" value={url} onChange={(e) => setUrl(e.target.value)} sx={{ flex: 2 }} />
        <TextField size="small" label="Компания" value={company} onChange={(e) => setCompany(e.target.value)} sx={{ flex: 1 }} />
        <TextField size="small" label="Должность" value={title} onChange={(e) => setTitle(e.target.value)} sx={{ flex: 1 }} />
        <Button type="submit" variant="contained" disabled={!valid || add.isPending}>
          Добавить
        </Button>
      </Stack>
      {add.isError && (
        <Alert severity="error" sx={{ mt: 1 }}>
          {errorText(add.error, 'Не удалось добавить')}
        </Alert>
      )}
    </Box>
  );
};

export const TrackerTab = () => {
  const [view, setView] = useState<View>('active');
  const [manual, setManual] = useState(false);
  const list = useApplications(view);
  const today = todayIso();
  const due = (list.data ?? []).filter((a) => a.next_contact_on && a.next_contact_on <= today).length;

  return (
    <Stack spacing={2.5}>
      <Funnel />
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} justifyContent="space-between" alignItems={{ sm: 'center' }}>
        <ToggleButtonGroup size="small" exclusive value={view} onChange={(_, v: View | null) => v && setView(v)} aria-label="Какие отклики показать">
          <ToggleButton value="active">В работе</ToggleButton>
          <ToggleButton value="closed">Закрытые</ToggleButton>
          <ToggleButton value="all">Все</ToggleButton>
        </ToggleButtonGroup>
        <Button startIcon={<Add />} onClick={() => setManual((v) => !v)}>
          Вакансия с другого сайта
        </Button>
      </Stack>
      <Collapse in={manual} unmountOnExit>
        <ManualForm onDone={() => setManual(false)} />
      </Collapse>
      {due > 0 && <Alert severity="warning">Запланированных контактов на сегодня и просроченных: {due}</Alert>}
      {list.isPending ? (
        <Skeleton variant="rounded" height={160} />
      ) : list.isError ? (
        <Alert severity="error">Не удалось загрузить трекер.</Alert>
      ) : list.data.length === 0 ? (
        <EmptyState
          compact
          icon={<TimelineOutlined />}
          title={view === 'closed' ? 'Закрытых откликов нет' : 'Трекер пуст'}
          description="Здесь появятся вакансии, на которые вы откликнулись. Отметьте «Я отправил» в очереди или добавьте вакансию кнопкой «В трекер»."
          action={
            view === 'closed' ? undefined : (
              <Button component={RouterLink} to="/jobs/queue" variant="contained">
                Открыть очередь
              </Button>
            )
          }
        />
      ) : (
        <Stack spacing={1.5}>
          {list.data.map((a) => (
            <Row key={a.id} item={a} />
          ))}
        </Stack>
      )}
    </Stack>
  );
};
