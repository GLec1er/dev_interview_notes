import { Link as RouterLink, useParams } from 'react-router-dom';
import { Alert, Box, Button, Link, Skeleton, Stack, Typography } from '@mui/material';
import {
  ArrowBack,
  HomeWorkOutlined,
  OpenInNew,
  PaymentsOutlined,
  PlaceOutlined,
  ScheduleOutlined,
  WarningAmberRounded,
} from '@mui/icons-material';
import { isAxiosError } from 'axios';
import { layout, radius, useTokens } from '../../theme/tokens';
import { useAddApplication, useJob } from '../../queries/jobs';
import type { JobDetail, MobilityStatus } from '../../types/jobs';
import { NotFoundPage } from '../NotFoundPage';
import { errorText } from '../BillingPage/format';
import { Description } from './Description';
import { PreparePanel } from './PreparePanel';
import { MOBILITY_LABEL, REGION_LABEL, ROLE_LABEL, STAGE_LABEL, WORKPLACE_LABEL, companyColors, countriesLine, fullDate, matchColor, salary, scoreParts, shortDate } from './format';
import { CompanyAvatar, Ring, ScorePill, ScoreRing } from './visuals';

const Block = ({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) => {
  const { c } = useTokens();
  return (
    <Box component="section" aria-label={title} sx={{ p: { xs: 2, sm: 2.5 }, border: `1px solid ${c.border}`, borderRadius: `${radius.lg}px`, backgroundColor: c.surface }}>
      <Stack direction="row" spacing={1} justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
        <Typography variant="subtitle2" component="h2" sx={{ fontWeight: 700 }}>
          {title}
        </Typography>
        {action}
      </Stack>
      {children}
    </Box>
  );
};

/** Факт в шапке: иконка + текст. */
const Fact = ({ icon, children, color }: { icon: React.ReactNode; children: React.ReactNode; color?: string }) => {
  const { c } = useTokens();
  return (
    <Stack direction="row" spacing={0.75} alignItems="center" sx={{ color: color ?? c.textMuted, minWidth: 0, '& svg': { fontSize: 18, color: color ?? c.textSubtle } }}>
      {icon}
      <Typography variant="body2" component="span" sx={{ fontWeight: color ? 650 : 450, overflowWrap: 'anywhere' }}>
        {children}
      </Typography>
    </Stack>
  );
};

const Actions = ({ job, fullWidth = false }: { job: JobDetail; fullWidth?: boolean }) => {
  const add = useAddApplication();
  return (
    <Stack spacing={1}>
      <Stack direction={fullWidth ? 'column' : 'row'} spacing={1} useFlexGap flexWrap="wrap">
        <Button variant="contained" size="large" fullWidth={fullWidth} endIcon={<OpenInNew fontSize="small" />} href={job.apply_url || job.url} target="_blank" rel="noopener noreferrer">
          Откликнуться на сайте
        </Button>
        {job.application_id ? (
          <Button component={RouterLink} to={job.stage === 'queued' ? '/jobs/queue' : '/jobs/tracker'} variant="outlined" size="large" fullWidth={fullWidth}>
            {job.stage ? STAGE_LABEL[job.stage] : 'В трекере'} →
          </Button>
        ) : (
          <Stack direction="row" spacing={1}>
            <Button variant="outlined" size="large" fullWidth={fullWidth} disabled={add.isPending} onClick={() => add.mutate({ posting_id: job.id, stage: 'queued' })}>
              В очередь
            </Button>
            <Button variant="outlined" size="large" fullWidth={fullWidth} disabled={add.isPending} onClick={() => add.mutate({ posting_id: job.id, stage: 'planned' })}>
              В трекер
            </Button>
          </Stack>
        )}
      </Stack>
      {add.isError && <Alert severity="error">{errorText(add.error, 'Не удалось добавить вакансию')}</Alert>}
    </Stack>
  );
};

/** Шапка: компания в её цвете, заголовок, где/формат/деньги, score и совпадение с резюме, действия. */
const Hero = ({ job }: { job: JobDetail }) => {
  const { c, mode } = useTokens();
  const colors = companyColors(job.company, mode);
  const pay = salary(job.compensation);
  const place = job.workplace ? WORKPLACE_LABEL[job.workplace] : job.remote ? 'Удалённо' : null;
  const where = countriesLine(job.countries, 6) || job.regions.map((r) => REGION_LABEL[r] ?? r).join(', ') || job.location;
  const primary = job.resumes.find((r) => r.is_primary) ?? job.resumes[0];
  const match = job.match?.percent ?? primary?.percent ?? null;

  return (
    <Box
      component="header"
      sx={{
        position: 'relative',
        overflow: 'hidden',
        p: { xs: 2.5, sm: 3.5 },
        pt: { xs: 3, sm: 4 },
        border: `1px solid ${c.border}`,
        borderRadius: `${radius.xl}px`,
        background: `radial-gradient(900px 320px at 0% 0%, ${colors.soft}, transparent 70%), radial-gradient(600px 260px at 100% 0%, ${c.heroGlow}, transparent 70%), ${c.surface}`,
        '&::before': { content: '""', position: 'absolute', top: 0, left: 0, right: 0, height: 4, background: colors.fill },
      }}
    >
      {/* На телефоне заголовок на всю ширину под строкой «аватар · компания», кольца — отдельной строкой */}
      <Box
        sx={{
          display: 'grid',
          columnGap: { xs: 2, md: 3 },
          rowGap: { xs: 2, sm: 0.5 },
          gridTemplateColumns: { xs: 'auto minmax(0, 1fr)', md: 'auto minmax(0, 1fr) auto' },
          gridTemplateAreas: {
            xs: '"av co" "main main" "rings rings"',
            sm: '"av co" "av main" "rings rings"',
            md: '"av co rings" "av main rings"',
          },
          gridTemplateRows: { sm: 'auto 1fr' },
          alignItems: 'start',
        }}
      >
        <Box sx={{ gridArea: 'av' }}>
          <CompanyAvatar name={job.company} size={72} />
        </Box>
        <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap" sx={{ gridArea: 'co', alignSelf: { xs: 'center', sm: 'start' }, minWidth: 0 }}>
          <Typography variant="body1" sx={{ fontWeight: 650, color: colors.ink }}>
            {job.company}
          </Typography>
          {job.is_new && (
            <Box component="span" sx={{ px: 1, borderRadius: `${radius.pill}px`, fontSize: 12, fontWeight: 650, lineHeight: '20px', color: c.accent, backgroundColor: c.accentSoft }}>
              новая
            </Box>
          )}
          {job.closed && (
            <Box component="span" sx={{ px: 1, borderRadius: `${radius.pill}px`, fontSize: 12, fontWeight: 650, lineHeight: '20px', color: c.danger, backgroundColor: c.dangerSoft }}>
              вакансия закрыта
            </Box>
          )}
        </Stack>
        <Box sx={{ gridArea: 'main', minWidth: 0 }}>
          <Typography
            variant="h4"
            component="h2"
            sx={{ fontSize: { xs: 24, sm: 30, md: 34 }, fontWeight: 750, lineHeight: 1.15, letterSpacing: '-0.025em', overflowWrap: 'anywhere' }}
          >
            {job.title}
          </Typography>
          <Stack direction="row" spacing={{ xs: 1.5, sm: 2.5 }} useFlexGap flexWrap="wrap" sx={{ mt: 1.5 }}>
            {where && <Fact icon={<PlaceOutlined />}>{where}</Fact>}
            {place && <Fact icon={<HomeWorkOutlined />}>{place}</Fact>}
            {pay && (
              <Fact icon={<PaymentsOutlined />} color={c.success}>
                {pay}
              </Fact>
            )}
            <Fact icon={<ScheduleOutlined />}>{job.posted ? `опубликована ${job.posted}` : `найдена ${shortDate(job.first_seen_at)}`}</Fact>
          </Stack>
          {job.countries.length > 0 && job.location && (
            <Typography variant="caption" sx={{ display: 'block', mt: 0.5, color: c.textSubtle, overflowWrap: 'anywhere' }}>
              {job.location}
            </Typography>
          )}
          {(job.role_group || job.warnings.length > 0) && (
            <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" sx={{ mt: 1.5 }}>
              {job.role_group && (
                <Box component="span" sx={{ px: 1.25, py: 0.25, borderRadius: `${radius.pill}px`, fontSize: 13, fontWeight: 600, color: c.accent, backgroundColor: c.accentSoft, border: `1px solid ${c.accentBorder}` }}>
                  {ROLE_LABEL[job.role_group] ?? job.role_group}
                </Box>
              )}
              {job.warnings.map((w) => (
                <Box
                  key={w}
                  component="span"
                  sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, px: 1.25, py: 0.25, borderRadius: `${radius.pill}px`, fontSize: 13, color: c.warning, backgroundColor: c.warningSoft }}
                >
                  <WarningAmberRounded sx={{ fontSize: 15 }} />
                  {w}
                </Box>
              ))}
            </Stack>
          )}
        </Box>
        <Stack
          direction="row"
          spacing={2.5}
          justifyContent={{ xs: 'space-around', md: 'flex-start' }}
          sx={{ gridArea: 'rings', mt: { sm: 2, md: 0 }, justifySelf: { md: 'end' }, p: { xs: 1.5, md: 2 }, borderRadius: `${radius.lg}px`, backgroundColor: c.surface2, border: `1px solid ${c.border}` }}
        >
          <Stack alignItems="center" spacing={0.5}>
            <ScoreRing score={job.score} size={84} />
            <Typography variant="caption" sx={{ color: c.textSubtle }}>
              оценка
            </Typography>
          </Stack>
          <Stack alignItems="center" spacing={0.5}>
            <Ring value={match} color={matchColor(match, c)} size={84} caption="%" label={match == null ? 'резюме: нет данных' : `резюме ${match}%`} />
            <Typography variant="caption" sx={{ color: c.textSubtle }}>
              {job.resumes.length ? 'резюме' : <Link component={RouterLink} to="/jobs/resume">добавить резюме</Link>}
            </Typography>
          </Stack>
        </Stack>
      </Box>
      <Box sx={{ mt: 3, pl: { sm: '96px' } }}>
        <Actions job={job} />
      </Box>
    </Box>
  );
};

/** «Почему в подборке» в боковой колонке: слагаемые score строками. */
const Why = ({ job }: { job: JobDetail }) => {
  const { c } = useTokens();
  const parts = scoreParts(job);
  const sum = job.score_parts.reduce((n, p) => n + p.points, 0);
  if (parts.length === 0) return null;
  return (
    <Block title="Почему в подборке">
      <Stack direction="row" spacing={0.5} useFlexGap flexWrap="wrap">
        {parts.map((p) => (
          <ScorePill key={p.label} part={p} />
        ))}
      </Stack>
      <Typography variant="caption" sx={{ display: 'block', mt: 1.25, color: c.textSubtle }}>
        Итог {job.score}
        {sum > 100 && ` (сумма ${sum}, ограничена 100)`}. В ленту попадают вакансии от 20.
      </Typography>
    </Block>
  );
};

const Bar = ({ value, color }: { value: number; color: string }) => {
  const { c } = useTokens();
  return (
    <Box sx={{ height: 6, borderRadius: 3, backgroundColor: c.border, overflow: 'hidden' }}>
      <Box sx={{ width: `${value}%`, height: '100%', borderRadius: 3, backgroundColor: color }} />
    </Box>
  );
};

const SkillList = ({ items, tone }: { items: string[]; tone: 'ok' | 'miss' }) => {
  const { c } = useTokens();
  const max = 10;
  return (
    <Stack direction="row" spacing={0.5} useFlexGap flexWrap="wrap" sx={{ mt: 0.75 }}>
      {items.slice(0, max).map((s) => (
        <Box
          key={s}
          component="span"
          sx={{ px: 0.75, py: 0.125, fontSize: 12, borderRadius: `${radius.sm}px`, color: tone === 'ok' ? c.success : c.warning, backgroundColor: tone === 'ok' ? c.successSoft : c.warningSoft }}
        >
          {s}
        </Box>
      ))}
      {items.length > max && (
        <Typography variant="caption" sx={{ color: c.textSubtle, alignSelf: 'center' }}>
          ещё {items.length - max}
        </Typography>
      )}
    </Stack>
  );
};

const Resumes = ({ job }: { job: JobDetail }) => {
  const { c } = useTokens();
  return (
    <Block title="Совпадение с резюме">
      {job.resumes.length === 0 ? (
        <Stack spacing={1} alignItems="flex-start">
          <Typography variant="body2" color="text.secondary">
            Добавьте резюме — покажем, каких навыков из вакансии в нём не хватает.
          </Typography>
          <Button component={RouterLink} to="/jobs/resume" size="small" variant="outlined">
            Добавить резюме
          </Button>
        </Stack>
      ) : (
        <Stack spacing={2}>
          {job.resumes.map((r) => (
            <Box key={r.resume_id}>
              <Stack direction="row" justifyContent="space-between" alignItems="baseline" spacing={1} sx={{ mb: 0.75 }}>
                <Typography variant="body2" sx={{ fontWeight: 600, minWidth: 0, overflowWrap: 'anywhere' }}>
                  {r.title}
                  {r.is_primary && (
                    <Box component="span" sx={{ ml: 0.75, fontSize: 12, fontWeight: 500, color: c.textSubtle }}>
                      основное
                    </Box>
                  )}
                </Typography>
                <Typography variant="body2" sx={{ fontWeight: 750, color: matchColor(r.percent, c), whiteSpace: 'nowrap' }}>
                  {r.percent == null ? '—' : `${r.percent}%`}
                </Typography>
              </Stack>
              {r.percent == null ? (
                <Typography variant="caption" color="text.secondary">
                  Нет навыков для сравнения
                </Typography>
              ) : (
                <Bar value={r.percent} color={matchColor(r.percent, c)} />
              )}
              {r.matched.length > 0 && <SkillList items={r.matched} tone="ok" />}
              {r.missing.length > 0 && (
                <>
                  <Typography variant="caption" sx={{ display: 'block', mt: 1, color: c.textSubtle }}>
                    Нет в резюме
                  </Typography>
                  <SkillList items={r.missing} tone="miss" />
                </>
              )}
            </Box>
          ))}
        </Stack>
      )}
    </Block>
  );
};

const AXES: { key: 'visa' | 'relocation' | 'work_authorization_required' | 'citizenship_required'; label: string; short: string; inverse?: boolean }[] = [
  { key: 'visa', label: 'Визовая поддержка', short: 'виза' },
  { key: 'relocation', label: 'Помощь с переездом', short: 'релокация' },
  { key: 'work_authorization_required', label: 'Нужно уже иметь право на работу', short: 'право на работу', inverse: true },
  { key: 'citizenship_required', label: 'Требуется гражданство', short: 'гражданство', inverse: true },
];

/** Найм из РФ: показываем только то, что нашлось в тексте; «не указано» — одной строкой. */
const Mobility = ({ job }: { job: JobDetail }) => {
  const { c } = useTokens();
  const m = job.mobility;
  const status = (k: (typeof AXES)[number]['key']): MobilityStatus => m[k] ?? 'unknown';
  const known = AXES.filter((a) => status(a.key) !== 'unknown');
  const unknown = AXES.filter((a) => status(a.key) === 'unknown');
  const tone = (s: MobilityStatus, inverse?: boolean) => {
    if (s === 'conditional') return c.info;
    if (s === 'mixed') return c.warning;
    const good = inverse ? s === 'no' : s === 'yes';
    return good ? c.success : c.danger;
  };
  return (
    <Block title="Найм кандидата из РФ">
      {known.length > 0 && (
        <Stack spacing={0.75} sx={{ mb: 1.25 }}>
          {known.map((a) => (
            <Stack key={a.key} direction="row" justifyContent="space-between" spacing={1.5} alignItems="baseline">
              <Typography variant="body2" color="text.secondary">
                {a.label}
              </Typography>
              <Typography variant="body2" sx={{ fontWeight: 650, color: tone(status(a.key), a.inverse), whiteSpace: 'nowrap' }}>
                {MOBILITY_LABEL[status(a.key)]}
              </Typography>
            </Stack>
          ))}
        </Stack>
      )}
      {m.russia_note && (
        <Typography variant="body2" sx={{ mb: 1 }}>
          {m.russia_note}
        </Typography>
      )}
      {unknown.length > 0 && (
        <Typography variant="caption" component="div" sx={{ color: c.textSubtle }}>
          {known.length === 0 ? 'В тексте не сказано про ' : 'Не указано: '}
          {unknown.map((a) => a.short).join(', ')}.
        </Typography>
      )}
      {(m.evidence ?? []).length > 0 && (
        <Stack spacing={0.75} sx={{ mt: 1.25 }}>
          {(m.evidence ?? []).map((e, i) => (
            <Typography key={i} variant="caption" sx={{ pl: 1, borderLeft: `2px solid ${c.border}`, color: c.textMuted }}>
              «{e.text}»
            </Typography>
          ))}
        </Stack>
      )}
      <Typography variant="caption" sx={{ display: 'block', mt: 1.25, color: c.textSubtle, opacity: 0.85 }}>
        Это разбор текста вакансии, не юридический вывод.
      </Typography>
    </Block>
  );
};

export const JobDetailPage = () => {
  const { postingId } = useParams();
  const query = useJob(postingId);
  const { c } = useTokens();

  if (query.isPending)
    return (
      <Stack spacing={2.5}>
        <Skeleton variant="rounded" height={240} />
        <Skeleton variant="rounded" height={320} />
      </Stack>
    );
  if (query.isError) {
    if (isAxiosError(query.error) && [404, 422].includes(query.error.response?.status ?? 0)) return <NotFoundPage />;
    return <Alert severity="error">Не удалось загрузить вакансию.</Alert>;
  }
  const job = query.data;

  return (
    <Stack spacing={2.5}>
      <Link component={RouterLink} to="/jobs" underline="hover" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, alignSelf: 'flex-start' }}>
        <ArrowBack fontSize="small" /> К ленте
      </Link>
      <Hero job={job} />

      <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(0, 1fr) 380px' }, alignItems: 'start' }}>
        <Stack spacing={2.5} sx={{ minWidth: 0 }}>
          <Block title="О вакансии">
            {job.description ? (
              <Description text={job.description} />
            ) : (
              <Typography variant="body2" color="text.secondary">
                Источник не отдал описание — откройте вакансию на сайте работодателя.
              </Typography>
            )}
          </Block>

          <PreparePanel job={job} />

          {(job.compensation.length > 0 || job.role_evidence.length > 0) && (
            <Block title="Из текста вакансии">
              <Stack spacing={1}>
                {job.compensation.map((x, i) => (
                  <Typography key={`c${i}`} variant="body2">
                    <Box component="span" sx={{ color: c.success, fontWeight: 650 }}>
                      Оплата:
                    </Box>{' '}
                    {x.text}
                  </Typography>
                ))}
                {job.role_evidence.map((e, i) => (
                  <Typography key={`e${i}`} variant="body2" sx={{ pl: 1.5, borderLeft: `2px solid ${c.accentBorder}`, color: c.textMuted }}>
                    «{e}»
                  </Typography>
                ))}
              </Stack>
            </Block>
          )}
        </Stack>

        <Stack spacing={2.5} sx={{ alignSelf: 'stretch' }}>
          <Resumes job={job} />
          <Why job={job} />
          <Mobility job={job} />
          {/* Шапка с кнопками уезжает при чтении описания — здесь действия остаются под рукой */}
          <Box
            sx={{
              display: { xs: 'none', lg: 'block' },
              position: 'sticky',
              top: layout.headerHeight + 16,
              p: 2,
              border: `1px solid ${c.border}`,
              borderRadius: `${radius.lg}px`,
              backgroundColor: c.surface,
            }}
          >
            <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 1.5, minWidth: 0 }}>
              <CompanyAvatar name={job.company} size={36} />
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="body2" noWrap sx={{ fontWeight: 650 }}>
                  {job.title}
                </Typography>
                <Typography variant="caption" noWrap component="div" sx={{ color: c.textSubtle }}>
                  {job.company} · score {job.score}
                </Typography>
              </Box>
            </Stack>
            <Actions job={job} fullWidth />
          </Box>
        </Stack>
      </Box>

      <Typography variant="caption" color="text.secondary">
        Источник: {job.source_company ?? job.company} ({job.platform}) · впервые найдена {fullDate(job.first_seen_at)} · последняя проверка {fullDate(job.last_seen_at)}
        {job.posted && ` · опубликована ${job.posted}`}
      </Typography>
    </Stack>
  );
};
