import { useState, type FormEvent, type ReactNode } from 'react';
import { isAxiosError } from 'axios';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  FormControl,
  FormControlLabel,
  InputLabel,
  MenuItem,
  Select,
  Skeleton,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import { KeyOutlined as KeyIcon, NetworkCheckOutlined as CheckIcon } from '@mui/icons-material';
import { useAISettings, useTestAISettings, useUpdateAISettings } from '../../../queries/admin';
import { radius, useTokens } from '../../../theme/tokens';
import type { AIAdminSettings, AITestResult } from '../../../types';
import { SectionHeader } from '../common';

const errorText = (err: unknown, fallback: string) => {
  if (isAxiosError(err)) {
    const detail = (err.response?.data as { detail?: unknown } | undefined)?.detail;
    if (typeof detail === 'string') return detail;
    if (err.response?.status === 422) return 'Проверьте значения: ключ без пробелов, лимит от 0 до 1000.';
  }
  return fallback;
};

const rub = (value: string) => `${Number(value).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₽`;

const Card = ({ title, children }: { title: string; children: ReactNode }) => {
  const { c } = useTokens();
  return (
    <Box component="section" aria-label={title} sx={{ p: { xs: 2, sm: 2.5 }, border: `1px solid ${c.border}`, borderRadius: `${radius.lg}px`, backgroundColor: c.surface }}>
      <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 650, mb: 1.5 }}>
        {title}
      </Typography>
      {children}
    </Box>
  );
};

const statusOf = (s: AIAdminSettings): { severity: 'success' | 'warning' | 'error' | 'info'; text: string } => {
  if (s.key_unreadable && !s.key_set)
    return { severity: 'error', text: 'Сохранённый ключ не расшифровывается: на сервере сменился SECRET_KEY. Введите ключ заново.' };
  if (!s.enabled) return { severity: 'info', text: 'ИИ-проверка выключена: пользователи оценивают ответы сами по эталону.' };
  if (!s.key_set) return { severity: 'warning', text: 'ИИ-проверка не работает: не задан ключ ProxyAPI. Добавьте его ниже.' };
  if (s.daily_limit_per_user <= 0) return { severity: 'warning', text: 'ИИ-проверка не работает: суточный лимит равен 0.' };
  return { severity: 'success', text: `ИИ-проверка работает: модель ${s.model}, до ${s.daily_limit_per_user} проверок в день на пользователя.` };
};

const TestResult = ({ result }: { result: AITestResult | undefined }) =>
  result ? (
    <Alert severity={result.ok ? 'success' : 'error'} sx={{ mt: 1.5 }}>
      {result.message} ({result.model})
    </Alert>
  ) : null;

const KeyCard = ({ settings }: { settings: AIAdminSettings }) => {
  const [key, setKey] = useState('');
  const update = useUpdateAISettings();
  const test = useTestAISettings();
  const trimmed = key.trim();

  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!trimmed) return;
    update.mutate({ api_key: trimmed }, { onSuccess: () => setKey('') });
  };

  const current =
    settings.key_source === 'admin'
      ? `Задан в админке: ${settings.key_hint ?? '…'}`
      : settings.key_source === 'env'
        ? `Берётся из .env сервера: ${settings.key_hint ?? '…'}`
        : 'Не задан';

  return (
    <Card title="Ключ ProxyAPI">
      <Typography variant="body2" sx={{ mb: 0.5 }}>
        {current}
      </Typography>
      <Typography variant="caption" color="text.secondary" component="p" sx={{ mb: 2 }}>
        Ключ создаётся в личном кабинете ProxyAPI. В базе он хранится зашифрованным: после сохранения его нельзя посмотреть, только заменить. Ключ из
        админки важнее ключа из .env.
      </Typography>
      <Box component="form" onSubmit={save}>
        <TextField
          label={settings.key_source === 'admin' ? 'Новый ключ (заменит текущий)' : 'Ключ ProxyAPI'}
          type="password"
          autoComplete="off"
          fullWidth
          size="small"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          slotProps={{ htmlInput: { maxLength: 300, spellCheck: false } }}
        />
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ mt: 1.5 }}>
          <Button type="submit" variant="contained" disabled={!trimmed || update.isPending} startIcon={update.isPending ? <CircularProgress size={14} color="inherit" /> : <KeyIcon />}>
            Сохранить ключ
          </Button>
          <Button
            variant="outlined"
            disabled={!trimmed || test.isPending}
            onClick={() => test.mutate({ api_key: trimmed })}
            startIcon={test.isPending ? <CircularProgress size={14} color="inherit" /> : <CheckIcon />}
          >
            Проверить этот ключ
          </Button>
          {settings.key_source === 'admin' && (
            <Button color="error" disabled={update.isPending} onClick={() => update.mutate({ clear_api_key: true })} sx={{ ml: { sm: 'auto !important' } }}>
              Удалить ключ
            </Button>
          )}
        </Stack>
      </Box>
      {settings.key_source === 'admin' && settings.env_key_set && (
        <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1 }}>
          Если удалить ключ из админки, будет использоваться ключ из .env.
        </Typography>
      )}
      {update.isError && (
        <Alert severity="error" sx={{ mt: 1.5 }}>
          {errorText(update.error, 'Не удалось сохранить ключ')}
        </Alert>
      )}
      <TestResult result={test.data} />
    </Card>
  );
};

const ModelCard = ({ settings }: { settings: AIAdminSettings }) => {
  const update = useUpdateAISettings();
  const test = useTestAISettings();
  const [model, setModel] = useState(settings.model);
  const [limit, setLimit] = useState(String(settings.daily_limit_per_user));
  const limitNumber = Number(limit);
  const limitValid = limit.trim() !== '' && Number.isInteger(limitNumber) && limitNumber >= 0 && limitNumber <= 1000;
  const dirty = model !== settings.model || limitNumber !== settings.daily_limit_per_user;
  const options = settings.models.some((m) => m.id === model) ? settings.models : [...settings.models, { id: model, price_in_rub: NaN, price_out_rub: NaN }];

  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!limitValid) return;
    update.mutate({
      model: model === settings.env_model ? null : model,
      daily_limit_per_user: limitNumber === settings.env_daily_limit ? null : limitNumber,
    });
  };

  return (
    <Card title="Модель и лимиты">
      <Box component="form" onSubmit={save}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
          <FormControl size="small" sx={{ flex: 2, minWidth: 0 }}>
            <InputLabel id="ai-model">Модель</InputLabel>
            <Select labelId="ai-model" label="Модель" value={model} onChange={(e) => setModel(e.target.value)}>
              {options.map((m) => (
                <MenuItem key={m.id} value={m.id}>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>
                      {m.id}
                      {m.id === settings.env_model ? ' · по умолчанию' : ''}
                    </Typography>
                    {Number.isFinite(m.price_in_rub) && (
                      <Typography variant="caption" color="text.secondary">
                        {m.price_in_rub} ₽ / {m.price_out_rub} ₽ за 1 млн токенов (вход / выход)
                      </Typography>
                    )}
                  </Box>
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <TextField
            label="Проверок в день на пользователя"
            size="small"
            type="number"
            value={limit}
            onChange={(e) => setLimit(e.target.value)}
            error={!limitValid}
            helperText={limitValid ? '0 — выключить проверку' : 'Целое число от 0 до 1000'}
            slotProps={{ htmlInput: { min: 0, max: 1000, step: 1 } }}
            sx={{ flex: 1 }}
          />
        </Stack>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ mt: 1.5 }}>
          <Button type="submit" variant="contained" disabled={!dirty || !limitValid || update.isPending}>
            Сохранить
          </Button>
          <Button
            variant="outlined"
            disabled={!settings.key_set || test.isPending}
            onClick={() => test.mutate({ model })}
            startIcon={test.isPending ? <CircularProgress size={14} color="inherit" /> : <CheckIcon />}
          >
            Проверить подключение
          </Button>
        </Stack>
      </Box>
      <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1 }}>
        Неудачные проверки тоже расходуют лимит: провайдер мог списать деньги.
      </Typography>
      {update.isError && (
        <Alert severity="error" sx={{ mt: 1.5 }}>
          {errorText(update.error, 'Не удалось сохранить настройки')}
        </Alert>
      )}
      <TestResult result={test.data} />
    </Card>
  );
};

const Stat = ({ label, value, hint }: { label: string; value: string | number; hint?: string }) => {
  const { c } = useTokens();
  return (
    <Box sx={{ p: 1.5, border: `1px solid ${c.border}`, borderRadius: `${radius.md}px`, minWidth: 0 }}>
      <Typography variant="caption" color="text.secondary">
        {label}
      </Typography>
      <Typography sx={{ fontWeight: 700, fontSize: '1.25rem', fontVariantNumeric: 'tabular-nums' }}>{value}</Typography>
      {hint && (
        <Typography variant="caption" color="text.secondary">
          {hint}
        </Typography>
      )}
    </Box>
  );
};

export const AdminAISettings = () => {
  const query = useAISettings();
  const update = useUpdateAISettings();
  const s = query.data;

  if (query.isPending) {
    return (
      <Box>
        <SectionHeader title="ИИ-проверка ответов" />
        <Stack spacing={2}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} variant="rounded" height={120} />
          ))}
        </Stack>
      </Box>
    );
  }
  if (!s) {
    return (
      <Box>
        <SectionHeader title="ИИ-проверка ответов" />
        <Alert severity="error">Не удалось загрузить настройки ИИ. Обновите страницу.</Alert>
      </Box>
    );
  }

  const status = statusOf(s);
  return (
    <Box>
      <SectionHeader
        title="ИИ-проверка ответов"
        count="Оценка ответов в режиме собеседования через ProxyAPI: ключ, модель, лимиты и расходы."
      />
      <Stack spacing={2}>
        <Alert severity={status.severity}>{status.text}</Alert>
        <Card title="Доступность">
          <FormControlLabel
            control={<Switch checked={s.enabled} disabled={update.isPending} onChange={(e) => update.mutate({ enabled: e.target.checked })} />}
            label="Кнопка «Проверить с ИИ» доступна пользователям"
          />
          <Typography variant="caption" color="text.secondary" component="p">
            Выключение сразу скрывает проверку у всех; ключ и настройки сохраняются.
          </Typography>
        </Card>
        <KeyCard settings={s} />
        <ModelCard key={`${s.model}:${s.daily_limit_per_user}`} settings={s} />
        <Card title="Расходы">
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, minmax(0,1fr))', md: 'repeat(4, minmax(0,1fr))' }, gap: 1.5 }}>
            <Stat label="Проверок сегодня" value={s.usage.today_reviews} hint={s.usage.today_failed ? `из них с ошибкой: ${s.usage.today_failed}` : undefined} />
            <Stat label="Потрачено сегодня" value={rub(s.usage.today_cost_rub)} />
            <Stat label="Проверок за месяц" value={s.usage.month_reviews} />
            <Stat label="Потрачено за месяц" value={rub(s.usage.month_cost_rub)} />
          </Box>
          <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1 }}>
            Сумма считается по ценам моделей из списка; сутки и месяц — по UTC. Точный остаток смотрите в кабинете ProxyAPI.
          </Typography>
        </Card>
      </Stack>
    </Box>
  );
};
