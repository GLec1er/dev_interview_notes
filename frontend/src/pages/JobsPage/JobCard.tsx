import { Link as RouterLink } from 'react-router-dom';
import { Box, Button, Chip, Stack, Tooltip, Typography } from '@mui/material';
import { OpenInNew, VisibilityOffOutlined, VisibilityOutlined } from '@mui/icons-material';
import { radius, useTokens } from '../../theme/tokens';
import type { JobListItem } from '../../types/jobs';
import { useAddApplication, useHideJob } from '../../queries/jobs';
import { errorText } from '../BillingPage/format';
import { MOBILITY_LABEL, REGION_LABEL, ROLE_LABEL, STAGE_LABEL, WORKPLACE_LABEL, hasSignal, salary, shortDate } from './format';

export const ScoreChip = ({ score }: { score: number }) => (
  <Tooltip title="Оценка VacPar: название, навыки из профиля, штрафы за ограничения">
    <Chip size="small" label={`score ${score}`} color={score >= 50 ? 'success' : score >= 30 ? 'primary' : 'default'} variant="outlined" />
  </Tooltip>
);

export const MatchChip = ({ percent }: { percent: number | null }) => (
  <Tooltip title="Доля навыков вакансии, найденных в основном резюме">
    <Chip size="small" label={percent == null ? 'резюме: —' : `резюме ${percent}%`} variant="outlined" color={percent != null && percent >= 60 ? 'success' : 'default'} />
  </Tooltip>
);

export const JobCard = ({ job }: { job: JobListItem }) => {
  const { c } = useTokens();
  const add = useAddApplication();
  const hide = useHideJob();
  const pay = salary(job.compensation);
  const place = job.workplace ? WORKPLACE_LABEL[job.workplace] : job.remote ? 'Удалённо' : null;
  const busy = add.isPending || hide.isPending;

  return (
    <Box
      component="article"
      aria-label={`${job.title} — ${job.company}`}
      sx={{ p: { xs: 2, sm: 2.5 }, border: `1px solid ${c.border}`, borderRadius: `${radius.lg}px`, backgroundColor: c.surface, opacity: job.hidden ? 0.6 : 1 }}
    >
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} justifyContent="space-between">
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.25 }}>
            {job.company}
            {job.is_new && (
              <Box component="span" sx={{ ml: 1, color: c.accent, fontWeight: 600 }}>
                новая
              </Box>
            )}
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
            {[job.location || null, place, job.regions.map((r) => REGION_LABEL[r] ?? r).join(', ') || null].filter(Boolean).join(' · ')}
          </Typography>
          <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" sx={{ mt: 1.25 }}>
            <ScoreChip score={job.score} />
            {job.match && <MatchChip percent={job.match.percent} />}
            {pay && <Chip size="small" label={pay} />}
            {hasSignal(job.visa) && <Chip size="small" color="info" variant="outlined" label={`виза: ${MOBILITY_LABEL[job.visa]}`} />}
            {hasSignal(job.relocation) && <Chip size="small" color="info" variant="outlined" label={`релокация: ${MOBILITY_LABEL[job.relocation]}`} />}
            {job.role_group && <Chip size="small" variant="outlined" label={ROLE_LABEL[job.role_group] ?? job.role_group} />}
            {job.warnings.map((w) => (
              <Chip key={w} size="small" color="warning" variant="outlined" label={w} />
            ))}
            {job.stage && <Chip size="small" color="secondary" label={STAGE_LABEL[job.stage]} />}
          </Stack>
        </Box>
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
          <Typography variant="caption" color="text.secondary">
            найдена {shortDate(job.first_seen_at)}
          </Typography>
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
