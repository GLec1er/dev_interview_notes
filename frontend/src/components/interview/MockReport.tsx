import { useEffect, useRef } from 'react';
import { Alert, Box, Button, Chip, CircularProgress, Stack, Typography } from '@mui/material';
import { Replay as ReplayIcon } from '@mui/icons-material';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { StatCard } from '../ui';
import { BitHost } from '../ui/BitHost';
import { bitSay } from '../ui/bitVoice';
import { useCreateMock, useMockReport } from '../../queries/mockInterview';
import { radius, useTokens } from '../../theme/tokens';
import { plural } from '../../utils/difficulty';
import type { MockQuestion, MockVerdict } from '../../types';
import { gradeLabel, INTERVIEW_ROLE } from './bitInterview';
import { ScoreBadge } from './ScoreBadge';
import { useScoreColors } from './score';
import { formatElapsed } from './time';

const Q: [string, string, string] = ['вопрос', 'вопроса', 'вопросов'];
/** 7.25 → «7,3»: дробные баллы с запятой, как в остальном интерфейсе. */
const num = (n: number) => n.toFixed(1).replace('.', ',');

const VERDICT: Record<MockVerdict, { title: (grade: string) => string; severity: 'success' | 'warning' | 'error'; bit: string }> = {
  pass: {
    title: (g) => `Прошли бы на ${g}`,
    severity: 'success',
    bit: 'Я бы позвал на следующий этап! Повтори слабые места — и вперёд на настоящее собеседование.',
  },
  borderline: {
    title: (g) => `На грани для ${g}`,
    severity: 'warning',
    bit: 'Почти! Интервьюер бы засомневался. Подтяни темы из списка ниже и попробуй ещё раз.',
  },
  fail: {
    title: (g) => `Пока не прошли бы на ${g}`,
    severity: 'error',
    bit: 'Пока рано, но теперь видно, что повторить. Разбери список ниже — и возвращайся.',
  },
};

const RepeatRow = ({ q }: { q: MockQuestion }) => {
  const { c } = useTokens();
  return (
    <Box component="li" sx={{ listStyle: 'none', px: 2, py: 1.5, borderBottom: `1px solid ${c.border}`, '&:last-of-type': { borderBottom: 0 } }}>
      <Stack direction="row" spacing={1.5} alignItems="flex-start">
        {q.score !== null ? (
          <ScoreBadge score={q.score} size="sm" />
        ) : (
          <Box sx={{ minWidth: 44, fontSize: '.75rem', color: c.textSubtle, pt: 0.25 }}>—</Box>
        )}
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography
            component={RouterLink}
            to={`/questions/${q.slug}`}
            sx={{ fontSize: '.875rem', fontWeight: 600, color: c.text, textDecoration: 'none', overflowWrap: 'anywhere', '&:hover': { color: c.accent } }}
          >
            {q.title}
          </Typography>
          <Typography variant="caption" component="div" sx={{ color: c.textMuted }}>
            {q.topic}
            {q.source === 'bank' && ' · похожий вопрос'}
            {q.score === null ? ' · без ответа' : q.self_assessed ? ' · своя оценка' : q.revealed ? ' · подсмотрен эталон' : ''}
            {q.overtime && ' · с перерасходом времени'}
          </Typography>
          {q.gaps.length > 0 && (
            <Box component="ul" sx={{ m: 0, mt: 0.5, pl: 2.25 }}>
              {q.gaps.map((g, i) => (
                <Typography component="li" variant="caption" key={i} sx={{ color: c.text, overflowWrap: 'anywhere' }}>
                  {g}
                </Typography>
              ))}
            </Box>
          )}
          {q.follow_ups.length > 0 && (
            <Typography variant="caption" component="div" sx={{ mt: 0.5, color: c.textMuted, overflowWrap: 'anywhere' }}>
              Уточнения: {q.follow_ups.map((f) => `«${f.question}» — ${f.skipped ? 'не знаю' : `${f.score}/10`}`).join('; ')}
            </Typography>
          )}
        </Box>
      </Stack>
    </Box>
  );
};

interface MockReportViewProps {
  interviewId: string;
  companyId: string;
}

/** Отчёт собеседования «как в компании»: вердикт по грейду, слабые темы, что повторить. */
export const MockReportView = ({ interviewId, companyId }: MockReportViewProps) => {
  const { c } = useTokens();
  const colors = useScoreColors();
  const navigate = useNavigate();
  const query = useMockReport(interviewId);
  const again = useCreateMock(companyId);
  const report = query.data;
  const announced = useRef(false);

  useEffect(() => {
    if (!report || announced.current) return;
    announced.current = true;
    bitSay(VERDICT[report.verdict].bit, report.verdict === 'pass' ? 'cheer' : 'focus');
  }, [report]);

  if (query.isPending) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 12 }}>
        <CircularProgress size={28} />
      </Box>
    );
  }
  if (!report) {
    return <Alert severity="error">Не удалось загрузить отчёт. Обновите страницу.</Alert>;
  }

  const { interview } = report;
  const grade = gradeLabel(interview.grade);
  const verdict = VERDICT[report.verdict];
  const total = interview.questions.length;
  const restart = () =>
    again.mutate(
      { grade: interview.grade, timer_mode: interview.timer_mode, follow_ups: interview.follow_ups },
      { onSuccess: (m) => navigate(`/companies/${companyId}/mock/${m.id}/0`) },
    );

  return (
    <Box>
      <BitHost role={INTERVIEW_ROLE} fallback="Подвожу итоги…" />
      <Typography variant="overline" component="div" sx={{ color: c.textSubtle }}>
        {interview.company_name} · {grade}
      </Typography>
      <Typography variant="h4" component="h1" sx={{ mb: 2 }}>
        Отчёт о собеседовании
      </Typography>

      <Alert severity={verdict.severity} sx={{ mb: 3 }}>
        <b>{verdict.title(grade)}.</b> Средний итог {num(report.average)} из 10 при пороге {String(report.pass_score).replace('.', ',')}
        {interview.grade === 'senior' && ', и ни один сложный вопрос не ниже 5'}. Вопрос без ответа считается как 0 — как на настоящем собеседовании.
      </Alert>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, minmax(0,1fr))', md: 'repeat(4, minmax(0,1fr))' }, gap: 1.5, mb: 3 }}>
        <StatCard
          label="Средний итог"
          value={`${num(report.average)}/10`}
          color={colors(Math.round(report.average)).fg}
          hint={`порог ${String(report.pass_score).replace('.', ',')}`}
        />
        <StatCard
          label="Отвечено"
          value={`${report.answered}/${total}`}
          hint={report.self_assessed ? `своя оценка: ${report.self_assessed}` : undefined}
        />
        <StatCard label="Время на ответы" value={formatElapsed(report.duration_seconds)} hint={`лимит ${Math.round(report.time_limit_seconds / 60)} мин`} />
        <StatCard
          label="С перерасходом"
          value={report.overtime_questions}
          color={report.overtime_questions ? c.warning : undefined}
          hint={`${plural(report.overtime_questions, Q)} дольше лимита`}
        />
      </Box>

      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        Состав: {report.company_count} {plural(report.company_count, Q)} из тех, что спрашивали в {interview.company_name}
        {report.bank_count > 0 && `, ${report.bank_count} ${plural(report.bank_count, ['похожий', 'похожих', 'похожих'])} из общего банка`}.
      </Typography>

      {(report.weak_topics.length > 0 || report.strong_topics.length > 0) && (
        <Box sx={{ mb: 3 }}>
          <Typography variant="h6" component="h2" sx={{ mb: 1 }}>
            Темы
          </Typography>
          <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.75 }}>
            {report.weak_topics.map((t) => (
              <Chip key={t.topic} size="small" label={`${t.topic} · ${num(t.average)}`} sx={{ bgcolor: colors(Math.round(t.average)).bg, color: colors(Math.round(t.average)).fg }} />
            ))}
            {report.strong_topics.map((t) => (
              <Chip key={t.topic} size="small" variant="outlined" label={`${t.topic} · ${num(t.average)}`} sx={{ color: c.success, borderColor: c.success }} />
            ))}
          </Stack>
          {report.weak_topics.length > 0 && (
            <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 0.75 }}>
              Слабые темы — средний итог ниже 7. Начните повторение с них.
            </Typography>
          )}
        </Box>
      )}

      {report.to_repeat.length > 0 && (
        <Box sx={{ mb: 3 }}>
          <Typography variant="h6" component="h2" sx={{ mb: 1 }}>
            Что повторить
          </Typography>
          <Box component="ul" aria-label="Что повторить" sx={{ m: 0, p: 0, border: `1px solid ${c.border}`, borderRadius: `${radius.lg}px`, bgcolor: c.surface }}>
            {report.to_repeat.map((q) => (
              <RepeatRow key={q.question_id} q={q} />
            ))}
          </Box>
        </Box>
      )}

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} useFlexGap flexWrap="wrap">
        <Button
          variant="contained"
          startIcon={again.isPending ? <CircularProgress size={16} color="inherit" /> : <ReplayIcon />}
          disabled={again.isPending}
          onClick={restart}
          sx={{ bgcolor: c.accent, color: c.onAccent, '&:hover': { bgcolor: c.accentHover } }}
        >
          Пройти ещё раз на {grade}
        </Button>
        <Button variant="outlined" onClick={() => navigate(`/companies/${companyId}/mock/${interviewId}/0`)}>
          Вернуться к ответам
        </Button>
        <Button component={RouterLink} to={`/companies/${companyId}/questions`} variant="text">
          К вопросам компании
        </Button>
      </Stack>
    </Box>
  );
};

