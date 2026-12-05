import { useState } from 'react';
import { Link as RouterLink, useParams } from 'react-router-dom';
import { Alert, Box, Button, Chip, Link, Skeleton, Stack, Typography } from '@mui/material';
import { ArrowBack, OpenInNew } from '@mui/icons-material';
import { isAxiosError } from 'axios';
import { radius, useTokens } from '../../theme/tokens';
import { useAddApplication, useJob } from '../../queries/jobs';
import type { JobDetail } from '../../types/jobs';
import { NotFoundPage } from '../NotFoundPage';
import { errorText } from '../BillingPage/format';
import { MatchChip, ScoreChip } from './JobCard';
import { PreparePanel } from './PreparePanel';
import { MOBILITY_LABEL, REGION_LABEL, ROLE_LABEL, STAGE_LABEL, WORKPLACE_LABEL, fullDate, salary } from './format';

const Block = ({ title, children }: { title: string; children: React.ReactNode }) => {
  const { c } = useTokens();
  return (
    <Box component="section" aria-label={title} sx={{ p: { xs: 2, sm: 2.5 }, border: `1px solid ${c.border}`, borderRadius: `${radius.lg}px`, backgroundColor: c.surface }}>
      <Typography variant="subtitle2" component="h2" sx={{ fontWeight: 650, mb: 1.25 }}>
        {title}
      </Typography>
      {children}
    </Box>
  );
};

const AXIS: Record<string, string> = {
  visa: 'Виза',
  relocation: 'Релокация',
  work_authorization_required: 'Право на работу',
  citizenship_required: 'Гражданство',
};

const Mobility = ({ job }: { job: JobDetail }) => {
  const m = job.mobility;
  const rows: [string, string][] = [
    ['Визовая поддержка', MOBILITY_LABEL[m.visa ?? 'unknown']],
    ['Помощь с переездом', MOBILITY_LABEL[m.relocation ?? 'unknown']],
    ['Нужно уже иметь право на работу', MOBILITY_LABEL[m.work_authorization_required ?? 'unknown']],
    ['Требование гражданства', MOBILITY_LABEL[m.citizenship_required ?? 'unknown']],
  ];
  return (
    <Block title="Доступность для кандидата из РФ">
      <Box component="dl" sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'auto 1fr' }, gap: 0.5, columnGap: 2, m: 0 }}>
        {rows.map(([k, v]) => (
          <Box key={k} sx={{ display: 'contents' }}>
            <Typography component="dt" variant="body2" color="text.secondary">
              {k}
            </Typography>
            <Typography component="dd" variant="body2" sx={{ m: 0, fontWeight: 550 }}>
              {v}
            </Typography>
          </Box>
        ))}
      </Box>
      {m.russia_note && (
        <Typography variant="body2" sx={{ mt: 1.5 }}>
          {m.russia_note}
        </Typography>
      )}
      {(m.evidence ?? []).length > 0 && (
        <Stack spacing={0.75} sx={{ mt: 1.5 }}>
          {(m.evidence ?? []).map((e, i) => (
            <Typography key={i} variant="caption" color="text.secondary">
              {AXIS[e.axis] ?? e.axis}: «{e.text}»
            </Typography>
          ))}
        </Stack>
      )}
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5 }}>
        Это разбор текста вакансии, не юридический вывод. Условия найма уточняйте у работодателя.
      </Typography>
    </Block>
  );
};

const Actions = ({ job }: { job: JobDetail }) => {
  const add = useAddApplication();
  return (
    <Stack spacing={1}>
      <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
        <Button variant="contained" endIcon={<OpenInNew fontSize="small" />} href={job.apply_url || job.url} target="_blank" rel="noopener noreferrer">
          Откликнуться на сайте
        </Button>
        {job.application_id ? (
          <Button component={RouterLink} to={job.stage === 'queued' ? '/jobs/queue' : '/jobs/tracker'} variant="outlined">
            {job.stage ? STAGE_LABEL[job.stage] : 'В трекере'} →
          </Button>
        ) : (
          <>
            <Button variant="outlined" disabled={add.isPending} onClick={() => add.mutate({ posting_id: job.id, stage: 'queued' })}>
              В очередь
            </Button>
            <Button variant="outlined" disabled={add.isPending} onClick={() => add.mutate({ posting_id: job.id, stage: 'planned' })}>
              В трекер
            </Button>
          </>
        )}
      </Stack>
      {add.isError && <Alert severity="error">{errorText(add.error, 'Не удалось добавить вакансию')}</Alert>}
    </Stack>
  );
};

export const JobDetailPage = () => {
  const { postingId } = useParams();
  const query = useJob(postingId);
  const [expanded, setExpanded] = useState(false);

  if (query.isPending) return <Skeleton variant="rounded" height={320} />;
  if (query.isError) {
    if (isAxiosError(query.error) && [404, 422].includes(query.error.response?.status ?? 0)) return <NotFoundPage />;
    return <Alert severity="error">Не удалось загрузить вакансию.</Alert>;
  }
  const job = query.data;
  const pay = salary(job.compensation);
  const place = job.workplace ? WORKPLACE_LABEL[job.workplace] : job.remote ? 'Удалённо' : null;
  const long = job.description.length > 2400;

  return (
    <Stack spacing={2.5} sx={{ maxWidth: 960 }}>
      <Link component={RouterLink} to="/jobs" underline="hover" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, alignSelf: 'flex-start' }}>
        <ArrowBack fontSize="small" /> К ленте
      </Link>
      <Box>
        <Typography variant="body2" color="text.secondary">
          {job.company}
          {job.closed && ' · вакансия закрыта'}
        </Typography>
        <Typography variant="h5" component="h2" sx={{ fontWeight: 700, overflowWrap: 'anywhere' }}>
          {job.title}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          {[job.location || null, place, job.regions.map((r) => REGION_LABEL[r] ?? r).join(', ') || null].filter(Boolean).join(' · ')}
        </Typography>
        <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" sx={{ mt: 1.25 }}>
          <ScoreChip score={job.score} />
          {job.match && <MatchChip percent={job.match.percent} />}
          {pay && <Chip size="small" label={pay} />}
          {job.role_group && <Chip size="small" variant="outlined" label={ROLE_LABEL[job.role_group] ?? job.role_group} />}
          {job.warnings.map((w) => (
            <Chip key={w} size="small" color="warning" variant="outlined" label={w} />
          ))}
        </Stack>
      </Box>
      <Actions job={job} />

      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' } }}>
        <Block title="Совпадение с резюме">
          {job.resumes.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              Резюме не добавлено. <Link component={RouterLink} to="/jobs/resume">Добавить</Link>
            </Typography>
          ) : (
            <Stack spacing={1.5}>
              {job.resumes.map((r) => (
                <Box key={r.resume_id}>
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>
                    {r.title}
                    {r.is_primary && ' · основное'}: {r.percent == null ? 'нет навыков для сравнения' : `${r.percent}%`}
                  </Typography>
                  {r.matched.length > 0 && (
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                      Есть: {r.matched.join(', ')}
                    </Typography>
                  )}
                  {r.missing.length > 0 && (
                    <Typography variant="caption" color="warning.main" sx={{ display: 'block' }}>
                      Нет в резюме: {r.missing.join(', ')}
                    </Typography>
                  )}
                </Box>
              ))}
            </Stack>
          )}
        </Block>
        <Mobility job={job} />
      </Box>

      <PreparePanel job={job} />

      {(job.compensation.length > 0 || job.role_evidence.length > 0) && (
        <Block title="Из текста вакансии">
          <Stack spacing={0.75}>
            {job.compensation.map((c, i) => (
              <Typography key={`c${i}`} variant="body2">
                Оплата: {c.text}
              </Typography>
            ))}
            {job.role_evidence.map((e, i) => (
              <Typography key={`e${i}`} variant="body2" color="text.secondary">
                «{e}»
              </Typography>
            ))}
          </Stack>
        </Block>
      )}

      <Block title="Описание">
        {job.description ? (
          <>
            <Typography variant="body2" sx={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>
              {long && !expanded ? `${job.description.slice(0, 2400)}…` : job.description}
            </Typography>
            {long && (
              <Button size="small" sx={{ mt: 1 }} onClick={() => setExpanded((v) => !v)}>
                {expanded ? 'Свернуть' : 'Показать полностью'}
              </Button>
            )}
          </>
        ) : (
          <Typography variant="body2" color="text.secondary">
            Источник не отдал описание — откройте вакансию на сайте работодателя.
          </Typography>
        )}
      </Block>
      <Typography variant="caption" color="text.secondary">
        Источник: {job.source_company ?? job.company} ({job.platform}) · впервые найдена {fullDate(job.first_seen_at)} · последняя проверка {fullDate(job.last_seen_at)}
        {job.posted && ` · опубликована ${job.posted}`}
      </Typography>
    </Stack>
  );
};
