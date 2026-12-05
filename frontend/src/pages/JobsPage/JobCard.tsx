import { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Button, Chip, Collapse, IconButton, Stack, Tooltip, Typography } from '@mui/material';
import {
  ArrowForward,
  ExpandMore,
  OpenInNew,
  PaymentsOutlined,
  PlaceOutlined,
  VisibilityOffOutlined,
  VisibilityOutlined,
} from '@mui/icons-material';
import { radius, transition, useTokens } from '../../theme/tokens';
import type { JobListItem } from '../../types/jobs';
import { useAddApplication, useHideJob } from '../../queries/jobs';
import { errorText } from '../BillingPage/format';
import { MOBILITY_LABEL, ROLE_LABEL, STAGE_LABEL, WORKPLACE_LABEL, companyColors, countriesLine, hasSignal, matchColor, salary, scoreParts, shortDate } from './format';
import { CompanyAvatar, ScorePill, ScoreRing } from './visuals';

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

const COMPACT = 4;
/** Отступ под текстовую колонку: аватар 48 + зазор 16. */
const INDENT = '64px';

/** «Почему в подборке»: коротко — главные слагаемые, по кнопке — все и сверка с резюме. */
const Reasons = ({ job }: { job: JobListItem }) => {
  const { c } = useTokens();
  const [open, setOpen] = useState(false);
  const parts = scoreParts(job);
  const sum = job.score_parts.reduce((n, p) => n + p.points, 0);
  const extra = parts.length - COMPACT;
  const hasDetails = extra > 0 || !!job.match;
  if (parts.length === 0 && !job.match) return null;
  return (
    <Box sx={{ mt: 1.5, pt: 1.5, pl: { sm: INDENT }, borderTop: `1px dashed ${c.border}` }}>
      <Stack direction="row" spacing={0.5} useFlexGap flexWrap="wrap" alignItems="center">
        <Typography variant="caption" sx={{ color: c.textSubtle, fontWeight: 600, mr: 0.5 }}>
          Почему в подборке
        </Typography>
        {parts.slice(0, COMPACT).map((p) => (
          <ScorePill key={p.label} part={p} />
        ))}
        {hasDetails && (
          <Button
            size="small"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            endIcon={<ExpandMore sx={{ transform: open ? 'rotate(180deg)' : 'none', transition }} />}
            sx={{ position: 'relative', zIndex: 1, minWidth: 0, px: 1, py: 0, fontSize: 12, color: c.textMuted }}
          >
            {open ? 'Свернуть' : extra > 0 ? `ещё ${extra}` : 'Детали'}
          </Button>
        )}
      </Stack>
      <Collapse in={open}>
        <Box sx={{ mt: 1, p: 1.25, borderRadius: `${radius.md}px`, backgroundColor: c.surface2, position: 'relative', zIndex: 1, cursor: 'auto' }}>
          {extra > 0 && (
            <Stack direction="row" spacing={0.5} useFlexGap flexWrap="wrap" sx={{ mb: job.match ? 1 : 0 }}>
              {parts.slice(COMPACT).map((p) => (
                <ScorePill key={p.label} part={p} />
              ))}
            </Stack>
          )}
          <Typography variant="caption" color="text.secondary" component="div">
            {job.role_group ? `Роль «${ROLE_LABEL[job.role_group] ?? job.role_group}», ` : ''}
            score {job.score}
            {sum > 100 && ' (сумма ограничена 100)'}
          </Typography>
          {job.match && (
            <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.5 }}>
              {job.match.matched.length > 0 && (
                <>
                  <Box component="span" sx={{ color: c.success, fontWeight: 600 }}>
                    Есть в резюме:
                  </Box>{' '}
                  {job.match.matched.slice(0, 8).join(', ')}
                </>
              )}
              {job.match.missing.length > 0 && (
                <>
                  {job.match.matched.length > 0 && ' · '}
                  <Box component="span" sx={{ color: c.warning, fontWeight: 600 }}>
                    Нет:
                  </Box>{' '}
                  {job.match.missing.slice(0, 8).join(', ')}
                </>
              )}
            </Typography>
          )}
        </Box>
      </Collapse>
    </Box>
  );
};

/** Совпадение с основным резюме под кольцом score. */
const MatchLabel = ({ percent }: { percent: number | null }) => {
  const { c } = useTokens();
  return (
    <Tooltip title="Доля навыков вакансии, найденных в основном резюме">
      <Typography
        variant="caption"
        sx={{ position: 'relative', zIndex: 1, display: 'block', textAlign: 'center', fontWeight: 650, color: matchColor(percent, c), whiteSpace: 'nowrap', mt: 0.5 }}
      >
        Резюме {percent ?? '—'}%
      </Typography>
    </Tooltip>
  );
};

export const JobCard = ({ job }: { job: JobListItem }) => {
  const { c, mode, shadow } = useTokens();
  const add = useAddApplication();
  const hide = useHideJob();
  const pay = salary(job.compensation);
  const place = job.workplace ? WORKPLACE_LABEL[job.workplace] : job.remote ? 'Удалённо' : null;
  const busy = add.isPending || hide.isPending;
  const where = countriesLine(job.countries) || job.location;
  const href = `/jobs/postings/${job.id}`;

  return (
    <Box
      component="article"
      aria-label={`${job.title} — ${job.company}`}
      sx={{
        position: 'relative',
        p: { xs: 2, sm: 2.5 },
        pb: { xs: 1.5, sm: 1.75 },
        border: `1px solid ${c.border}`,
        borderRadius: `${radius.lg}px`,
        // Лёгкий отсвет цвета компании в углу — карточки в ленте различаются с первого взгляда
        background: `radial-gradient(520px 140px at 0 0, ${companyColors(job.company, mode).soft}, transparent 70%), ${c.surface}`,
        opacity: job.hidden ? 0.6 : 1,
        transition: 'border-color .15s, box-shadow .15s, transform .15s',
        // Вся карточка открывает вакансию (растянутая ссылка заголовка), кнопки лежат поверх
        '& button, & a:not([data-card-link]), & [role="img"]': { position: 'relative', zIndex: 1 },
        '&:hover': { borderColor: c.accentBorder, boxShadow: shadow.md, transform: 'translateY(-1px)' },
        '&:hover [data-more]': { color: c.accent, gap: 1 },
        '&:hover [data-card-link]': { color: c.accent },
        '&:focus-within': { borderColor: c.accentBorder },
      }}
    >
      {/* На телефоне заголовок идёт на всю ширину под строкой «аватар · компания · score» */}
      <Box
        sx={{
          display: 'grid',
          columnGap: { xs: 1.5, sm: 2 },
          gridTemplateColumns: 'auto minmax(0, 1fr) auto',
          gridTemplateAreas: { xs: '"av head ring" "main main main"', sm: '"av head ring" "av main ring"' },
          gridTemplateRows: { sm: 'auto 1fr' },
          alignItems: 'start',
        }}
      >
        <Box sx={{ gridArea: 'av' }}>
          <CompanyAvatar name={job.company} size={48} />
        </Box>
        <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap" sx={{ gridArea: 'head', alignSelf: { xs: 'center', sm: 'start' }, minWidth: 0 }}>
          <Typography variant="body2" sx={{ fontWeight: 600, color: c.text }}>
            {job.company}
          </Typography>
          {job.is_new && (
            <Box
              component="span"
              sx={{ px: 0.75, borderRadius: `${radius.pill}px`, fontSize: 11, fontWeight: 650, lineHeight: '18px', color: c.accent, backgroundColor: c.accentSoft }}
            >
              новая
            </Box>
          )}
          <Typography variant="caption" sx={{ color: c.textSubtle }}>
            найдена {shortDate(job.first_seen_at)}
          </Typography>
        </Stack>
        <Box sx={{ gridArea: 'main', minWidth: 0, mt: { xs: 1.25, sm: 0.25 } }}>
          <Typography
            component={RouterLink}
            to={href}
            data-card-link
            variant="h6"
            sx={{
              display: 'block',
              fontSize: { xs: 16, sm: 18 },
              fontWeight: 700,
              lineHeight: 1.3,
              letterSpacing: '-0.01em',
              color: 'text.primary',
              textDecoration: 'none',
              overflowWrap: 'anywhere',
              transition: 'color .15s',
              '&::after': { content: '""', position: 'absolute', inset: 0, borderRadius: `${radius.lg}px` },
              '&:focus-visible': { outline: 'none' },
              '&:focus-visible::after': { boxShadow: shadow.focus },
            }}
          >
            {job.title}
          </Typography>
          <Stack direction="row" spacing={{ xs: 1, sm: 2 }} useFlexGap flexWrap="wrap" alignItems="center" sx={{ mt: 0.75, color: c.textMuted }}>
            {where && (
              <Stack direction="row" spacing={0.5} alignItems="center" sx={{ minWidth: 0 }}>
                <PlaceOutlined sx={{ fontSize: 16, color: c.textSubtle }} />
                <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>
                  {where}
                  {place && ` · ${place}`}
                </Typography>
              </Stack>
            )}
            {pay && (
              <Stack direction="row" spacing={0.5} alignItems="center">
                <PaymentsOutlined sx={{ fontSize: 16, color: c.success }} />
                <Typography variant="body2" sx={{ fontWeight: 650, color: c.success }}>
                  {pay}
                </Typography>
              </Stack>
            )}
          </Stack>
          {job.countries.length > 0 && job.location && (
            <Typography variant="caption" sx={{ display: 'block', mt: 0.25, ml: 2.5, color: c.textSubtle, overflowWrap: 'anywhere' }}>
              {job.location}
            </Typography>
          )}
          {(job.role_group || job.stage || hasSignal(job.visa) || hasSignal(job.relocation)) && (
            <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" sx={{ mt: 1 }}>
              {job.role_group && (
                <Chip size="small" label={ROLE_LABEL[job.role_group] ?? job.role_group} sx={{ backgroundColor: c.accentSoft, color: c.accent, fontWeight: 600 }} />
              )}
              {job.stage && <Chip size="small" color="secondary" label={STAGE_LABEL[job.stage]} />}
              {hasSignal(job.visa) && <Chip size="small" color="info" variant="outlined" label={`виза: ${MOBILITY_LABEL[job.visa]}`} />}
              {hasSignal(job.relocation) && <Chip size="small" color="info" variant="outlined" label={`релокация: ${MOBILITY_LABEL[job.relocation]}`} />}
            </Stack>
          )}
        </Box>
        <Box sx={{ gridArea: 'ring' }}>
          <ScoreRing score={job.score} size={56} />
          {job.match && <MatchLabel percent={job.match.percent} />}
        </Box>
      </Box>

      <Reasons job={job} />

      <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" alignItems="center" sx={{ mt: 1.5, pl: { sm: INDENT } }}>
        <Button size="small" variant="contained" endIcon={<OpenInNew fontSize="small" />} href={job.apply_url || job.url} target="_blank" rel="noopener noreferrer">
          Откликнуться
        </Button>
        {!job.application_id && (
          <>
            <Button size="small" variant="outlined" disabled={busy} onClick={() => add.mutate({ posting_id: job.id, stage: 'queued' })}>
              В очередь
            </Button>
            <Button size="small" variant="outlined" disabled={busy} onClick={() => add.mutate({ posting_id: job.id, stage: 'planned' })}>
              В трекер
            </Button>
          </>
        )}
        <Tooltip title={job.hidden ? 'Вернуть в ленту' : 'Скрыть из ленты'}>
          <span style={{ position: 'relative', zIndex: 1 }}>
            <IconButton
              size="small"
              aria-label={job.hidden ? 'Вернуть' : 'Скрыть'}
              disabled={busy}
              onClick={() => hide.mutate({ id: job.id, hidden: !job.hidden })}
              sx={{ color: c.textSubtle }}
            >
              {job.hidden ? <VisibilityOutlined fontSize="small" /> : <VisibilityOffOutlined fontSize="small" />}
            </IconButton>
          </span>
        </Tooltip>
        <Box
          data-more
          aria-hidden
          sx={{ ml: 'auto', display: 'inline-flex', alignItems: 'center', gap: 0.5, fontSize: 13, fontWeight: 600, color: c.textMuted, transition }}
        >
          Подробнее <ArrowForward sx={{ fontSize: 16 }} />
        </Box>
      </Stack>
      {add.isError && (
        <Typography role="alert" variant="body2" color="error" sx={{ mt: 1 }}>
          {errorText(add.error, 'Не удалось добавить вакансию')}
        </Typography>
      )}
    </Box>
  );
};
