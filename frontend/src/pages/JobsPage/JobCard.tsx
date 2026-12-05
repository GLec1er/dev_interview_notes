import { Link as RouterLink } from 'react-router-dom';
import { Box, Button, Chip, Stack, Tooltip, Typography } from '@mui/material';
import { OpenInNew, VisibilityOffOutlined, VisibilityOutlined } from '@mui/icons-material';
import { radius, useTokens } from '../../theme/tokens';
import type { JobListItem, ScorePart } from '../../types/jobs';
import { useAddApplication, useHideJob } from '../../queries/jobs';
import { errorText } from '../BillingPage/format';
import { MOBILITY_LABEL, ROLE_LABEL, STAGE_LABEL, WORKPLACE_LABEL, countryName, hasSignal, salary, shortDate } from './format';

const tier = (score: number) => (score >= 50 ? 'success' : score >= 30 ? 'primary' : 'default');

export const ScoreChip = ({ score }: { score: number }) => (
  <Tooltip title="Оценка VacPar: название, навыки из профиля, штрафы за ограничения">
    <Chip size="small" label={`score ${score}`} color={tier(score)} variant="outlined" />
  </Tooltip>
);

export const MatchChip = ({ percent }: { percent: number | null }) => (
  <Tooltip title="Доля навыков вакансии, найденных в основном резюме">
    <Chip size="small" label={percent == null ? 'резюме: —' : `резюме ${percent}%`} variant="outlined" color={percent != null && percent >= 60 ? 'success' : 'default'} />
  </Tooltip>
);

/** Флаг страны из кода ISO: два «региональных» символа Unicode. */
const flag = (code: string) => String.fromCodePoint(...[...code.toUpperCase()].map((ch) => 0x1f1a5 + ch.charCodeAt(0)));

/** Крупный score слева: сразу видно, насколько вакансия подходит. */
const ScoreBadge = ({ score }: { score: number }) => {
  const { c } = useTokens();
  const color = score >= 50 ? c.success : score >= 30 ? c.accent : c.textMuted;
  return (
    <Tooltip title="Score VacPar: бонусы за слова в названии и навыки, штрафы за ограничения. В ленту попадают вакансии от 20.">
      <Box
        aria-label={`score ${score}`}
        sx={{
          width: 52,
          height: 52,
          flexShrink: 0,
          display: 'grid',
          placeItems: 'center',
          alignContent: 'center',
          borderRadius: `${radius.md}px`,
          border: `1px solid ${color}`,
          color,
          lineHeight: 1,
        }}
      >
        <Box component="span" sx={{ fontSize: 20, fontWeight: 700 }}>
          {score}
        </Box>
        <Box component="span" sx={{ fontSize: 10, mt: 0.25, opacity: 0.8 }}>
          score
        </Box>
      </Box>
    </Tooltip>
  );
};

/** «Почему в подборке»: из чего сложился score и что совпало с резюме. */
const Reasons = ({ job }: { job: JobListItem }) => {
  const { c } = useTokens();
  const parts: ScorePart[] = job.score_parts.length ? job.score_parts : job.matched.map((label) => ({ label, points: 0 }));
  const sum = job.score_parts.reduce((n, p) => n + p.points, 0);
  return (
    <Box sx={{ mt: 1.25, p: 1.25, borderRadius: `${radius.md}px`, backgroundColor: c.surface2 }}>
      <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 0.75 }}>
        <strong>Почему в подборке:</strong>{' '}
        {job.role_group ? `роль «${ROLE_LABEL[job.role_group] ?? job.role_group}», ` : ''}
        score {job.score}
        {sum > 100 && ' (сумма ограничена 100)'}
      </Typography>
      <Stack direction="row" spacing={0.5} useFlexGap flexWrap="wrap">
        {parts.map((p) => (
          <Box
            key={p.label}
            component="span"
            sx={{
              px: 0.75,
              py: 0.125,
              fontSize: 12,
              borderRadius: 1,
              border: `1px solid ${p.points < 0 ? c.warning : c.border}`,
              color: p.points < 0 ? c.warning : 'text.primary',
              backgroundColor: c.surface,
            }}
          >
            {p.points ? (
              <Box component="span" sx={{ fontWeight: 650, mr: 0.5, color: p.points < 0 ? c.warning : c.success }}>
                {p.points > 0 ? `+${p.points}` : p.points}
              </Box>
            ) : null}
            {p.label}
          </Box>
        ))}
      </Stack>
      {job.match && (
        <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.75 }}>
          <strong>Резюме {job.match.percent ?? '—'}%</strong>
          {job.match.matched.length > 0 && ` · есть: ${job.match.matched.slice(0, 6).join(', ')}`}
          {job.match.missing.length > 0 && ` · нет: ${job.match.missing.slice(0, 6).join(', ')}`}
        </Typography>
      )}
    </Box>
  );
};

export const JobCard = ({ job }: { job: JobListItem }) => {
  const { c } = useTokens();
  const add = useAddApplication();
  const hide = useHideJob();
  const pay = salary(job.compensation);
  const place = job.workplace ? WORKPLACE_LABEL[job.workplace] : job.remote ? 'Удалённо' : null;
  const busy = add.isPending || hide.isPending;
  const countries = job.countries.slice(0, 4).map((code) => `${flag(code)} ${countryName(code)}`);
  if (job.countries.length > 4) countries.push(`ещё ${job.countries.length - 4}`);

  return (
    <Box
      component="article"
      aria-label={`${job.title} — ${job.company}`}
      sx={{
        p: { xs: 2, sm: 2.5 },
        border: `1px solid ${c.border}`,
        borderRadius: `${radius.lg}px`,
        backgroundColor: c.surface,
        opacity: job.hidden ? 0.6 : 1,
        transition: 'border-color .15s',
        '&:hover': { borderColor: c.borderStrong },
      }}
    >
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} justifyContent="space-between">
        <Stack direction="row" spacing={2} sx={{ minWidth: 0, flex: 1 }}>
          <ScoreBadge score={job.score} />
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.25 }}>
              {job.company}
              {job.is_new && (
                <Box component="span" sx={{ ml: 1, color: c.accent, fontWeight: 600 }}>
                  новая
                </Box>
              )}
              {' · '}найдена {shortDate(job.first_seen_at)}
            </Typography>
            <Typography
              component={RouterLink}
              to={`/jobs/postings/${job.id}`}
              variant="subtitle1"
              sx={{ fontWeight: 650, color: 'text.primary', textDecoration: 'none', '&:hover': { textDecoration: 'underline' }, overflowWrap: 'anywhere' }}
            >
              {job.title}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25, overflowWrap: 'anywhere' }}>
              {[countries.join(', ') || job.location || null, place].filter(Boolean).join(' · ')}
            </Typography>
            {job.countries.length > 0 && job.location && (
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', overflowWrap: 'anywhere', opacity: 0.8 }}>
                {job.location}
              </Typography>
            )}
            <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" sx={{ mt: 1 }}>
              {pay && <Chip size="small" label={pay} color="success" variant="outlined" />}
              {hasSignal(job.visa) && <Chip size="small" color="info" variant="outlined" label={`виза: ${MOBILITY_LABEL[job.visa]}`} />}
              {hasSignal(job.relocation) && <Chip size="small" color="info" variant="outlined" label={`релокация: ${MOBILITY_LABEL[job.relocation]}`} />}
              {job.stage && <Chip size="small" color="secondary" label={STAGE_LABEL[job.stage]} />}
            </Stack>
            <Reasons job={job} />
          </Box>
        </Stack>
        <Stack direction={{ xs: 'row', md: 'column' }} spacing={1} alignItems={{ md: 'flex-end' }} sx={{ flexShrink: 0, flexWrap: 'wrap', rowGap: 1 }}>
          <Button size="small" variant="contained" endIcon={<OpenInNew fontSize="small" />} href={job.apply_url || job.url} target="_blank" rel="noopener noreferrer">
            Откликнуться
          </Button>
          {!job.application_id && (
            <Stack direction="row" spacing={1}>
              <Button size="small" variant="outlined" disabled={busy} onClick={() => add.mutate({ posting_id: job.id, stage: 'queued' })}>
                В очередь
              </Button>
              <Button size="small" variant="outlined" disabled={busy} onClick={() => add.mutate({ posting_id: job.id, stage: 'planned' })}>
                В трекер
              </Button>
            </Stack>
          )}
          <Button
            size="small"
            color="inherit"
            disabled={busy}
            startIcon={job.hidden ? <VisibilityOutlined fontSize="small" /> : <VisibilityOffOutlined fontSize="small" />}
            onClick={() => hide.mutate({ id: job.id, hidden: !job.hidden })}
          >
            {job.hidden ? 'Вернуть' : 'Скрыть'}
          </Button>
        </Stack>
      </Stack>
      {add.isError && (
        <Typography role="alert" variant="body2" color="error" sx={{ mt: 1 }}>
          {errorText(add.error, 'Не удалось добавить вакансию')}
        </Typography>
      )}
    </Box>
  );
};
