import { useState } from 'react';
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
  Stack,
  Switch,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { WorkOutlineRounded as WorkIcon } from '@mui/icons-material';
import { isAxiosError } from 'axios';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { gradeLabel } from '../../components/interview/bitInterview';
import { useAIReviewStatus } from '../../queries/interview';
import { useCreateMock, useMockHistory, useMockPreview } from '../../queries/mockInterview';
import { radius, useTokens } from '../../theme/tokens';
import { plural } from '../../utils/difficulty';
import type { MockGrade, MockSummary, TimerMode } from '../../types';

const GRADES: MockGrade[] = ['junior', 'middle', 'senior'];
const Q: [string, string, string] = ['вопрос', 'вопроса', 'вопросов'];
const VERDICT_LABEL: Record<MockSummary['verdict'], string> = { pass: 'прошли бы', borderline: 'на грани', fail: 'пока нет' };
const TIMER_LABEL: Record<TimerMode, string> = {
  soft: 'Мягкий: предупреждает',
  strict: 'Строгий: сдаёт ответ по времени',
  off: 'Без таймера',
};
const dateFormat = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

const HistoryRow = ({ item, companyId }: { item: MockSummary; companyId: string }) => {
  const { c } = useTokens();
  const done = Boolean(item.finished_at);
  const color = item.verdict === 'pass' ? c.success : item.verdict === 'borderline' ? c.warning : c.danger;
  return (
    <Stack direction="row" spacing={1.5} alignItems="center" sx={{ py: 0.75, borderTop: `1px solid ${c.border}`, flexWrap: 'wrap' }}>
      <Typography variant="body2" sx={{ minWidth: 0, flex: 1 }}>
        {gradeLabel(item.grade)} · {dateFormat.format(new Date(item.started_at))}
        <Box component="span" sx={{ color: c.textMuted }}>
          {' '}
          · {done ? `${item.average.toFixed(1).replace('.', ',')} из 10, ` : `отвечено ${item.answered} из ${item.total}`}
        </Box>
        {done && (
          <Box component="span" sx={{ color, fontWeight: 600 }}>
            {VERDICT_LABEL[item.verdict]}
          </Box>
        )}
      </Typography>
      <Button size="small" component={RouterLink} to={`/companies/${companyId}/mock/${item.id}/${done ? 'results' : '0'}`}>
        {done ? 'Отчёт' : 'Продолжить'}
      </Button>
    </Stack>
  );
};

/** Вход в собеседование «как в компании на грейд»: грейд, состав, таймер, история. */
export const MockInterviewCard = ({ companyId, companyName }: { companyId: string; companyName: string }) => {
  const { c } = useTokens();
  const navigate = useNavigate();
  const [grade, setGrade] = useState<MockGrade>('middle');
  const [timerMode, setTimerMode] = useState<TimerMode>('soft');
  const [followUps, setFollowUps] = useState(true);
  const preview = useMockPreview(companyId, grade);
  const history = useMockHistory(companyId);
  const ai = useAIReviewStatus();
  const create = useCreateMock(companyId);
  const p = preview.data;
  const left = ai.data ? Math.max(0, ai.data.daily_limit - ai.data.used_today) : null;
  const aiOff = ai.data && !ai.data.enabled;
  const createError =
    create.error && isAxiosError(create.error) && create.error.response?.status === 409
      ? 'Для этой компании пока не набралось вопросов.'
      : create.error
        ? 'Не удалось начать собеседование. Попробуйте ещё раз.'
        : null;

  const start = () =>
    create.mutate(
      { grade, timer_mode: timerMode, follow_ups: followUps },
      { onSuccess: (m) => navigate(`/companies/${companyId}/mock/${m.id}/0`) },
    );

  return (
    <Box
      component="section"
      aria-label="Собеседование как в компании"
      sx={{ mb: 3, p: { xs: 1.5, sm: 2 }, border: `1px solid ${c.border}`, borderRadius: `${radius.lg}px`, bgcolor: c.panel }}
    >
      <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 1.5 }}>
        <Box sx={{ width: 36, height: 36, flexShrink: 0, display: 'grid', placeItems: 'center', borderRadius: `${radius.md}px`, bgcolor: c.surface, color: c.accent }}>
          <WorkIcon fontSize="small" />
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="body2" sx={{ fontWeight: 650 }}>
            Собеседование как в {companyName}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            С лимитом времени и отчётом: прошли бы вы на выбранный грейд и что повторить.
          </Typography>
        </Box>
      </Stack>

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} alignItems={{ md: 'center' }} useFlexGap flexWrap="wrap">
        <ToggleButtonGroup
          size="small"
          exclusive
          value={grade}
          onChange={(_, v: MockGrade | null) => v && setGrade(v)}
          aria-label="Грейд"
        >
          {GRADES.map((g) => (
            <ToggleButton key={g} value={g} sx={{ px: 2 }}>
              {gradeLabel(g)}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        <FormControl size="small" sx={{ minWidth: 240 }}>
          <InputLabel id="mock-timer">Таймер</InputLabel>
          <Select labelId="mock-timer" label="Таймер" value={timerMode} onChange={(e) => setTimerMode(e.target.value as TimerMode)}>
            {(['soft', 'strict', 'off'] as TimerMode[]).map((m) => (
              <MenuItem key={m} value={m}>
                {TIMER_LABEL[m]}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        <FormControlLabel
          control={<Switch checked={followUps} onChange={(e) => setFollowUps(e.target.checked)} />}
          label="Уточняющие вопросы ИИ"
          sx={{ mr: 0 }}
        />
      </Stack>

      <Typography variant="body2" sx={{ mt: 1.5, color: c.textMuted }} aria-live="polite">
        {p ? (
          <>
            {p.total} {plural(p.total, Q)} за {p.preset.minutes} мин, до {p.preset.question_minutes} мин на ответ, порог {String(p.preset.pass_score).replace('.', ',')}.{' '}
            {p.company_count} — из тех, что спрашивали в {companyName}
            {p.bank_count > 0 && `, ${p.bank_count} — похожие из общего банка`}
            {p.behavioral && ', последний — поведенческий'}.
          </>
        ) : preview.isError ? (
          'Не удалось подобрать состав. Обновите страницу.'
        ) : (
          'Подбираю состав…'
        )}
      </Typography>
      {p && left !== null && !aiOff && left < p.total && (
        <Typography variant="caption" component="p" sx={{ color: c.warning, mt: 0.5 }}>
          ИИ-проверок на сегодня осталось {left}, а вопросов {p.total}: остальные ответы оцените сами.
        </Typography>
      )}
      {aiOff && (
        <Typography variant="caption" component="p" sx={{ color: c.textMuted, mt: 0.5 }}>
          ИИ-проверка выключена: ответы оцените сами.
        </Typography>
      )}
      {createError && (
        <Alert severity="error" sx={{ mt: 1.5 }}>
          {createError}
        </Alert>
      )}
      <Button
        variant="contained"
        onClick={start}
        disabled={create.isPending || !p || p.total === 0}
        startIcon={create.isPending ? <CircularProgress size={16} color="inherit" /> : undefined}
        sx={{ mt: 1.5, bgcolor: c.accent, color: c.onAccent, '&:hover': { bgcolor: c.accentHover } }}
      >
        Начать на {gradeLabel(grade)}
      </Button>

      {history.data && history.data.length > 0 && (
        <Box sx={{ mt: 2 }} aria-label="История собеседований">
          <Typography variant="caption" sx={{ color: c.textSubtle, display: 'block', mb: 0.5 }}>
            Прошлые попытки
          </Typography>
          {history.data.slice(0, 5).map((item) => (
            <HistoryRow key={item.id} item={item} companyId={companyId} />
          ))}
        </Box>
      )}
    </Box>
  );
};
