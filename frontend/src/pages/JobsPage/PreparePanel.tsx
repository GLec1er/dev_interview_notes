import { useMemo, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  InputLabel,
  Link,
  MenuItem,
  Select,
  Skeleton,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import {
  AutoAwesomeOutlined,
  ContentCopy,
  EditNoteOutlined,
  MailOutline,
  OpenInNew,
} from '@mui/icons-material';
import { radius, useTokens } from '../../theme/tokens';
import {
  useAddApplication,
  useLetterAI,
  usePrepare,
  useResumes,
  useSaveResume,
  useUpdateApplication,
} from '../../queries/jobs';
import type { JobDetail, JobPrepare, RequirementCheck, Verdict } from '../../types/jobs';
import { errorText } from '../BillingPage/format';
import { applyEdits } from './tailor';

type Tone = Verdict['tone'];
const TONE: Record<Tone, { label: string; color: 'success' | 'warning' | 'error' | 'default' }> = {
  found: { label: 'Подтверждено', color: 'success' },
  partial: { label: 'Частично', color: 'warning' },
  missing: { label: 'Нет в резюме', color: 'error' },
  manual: { label: 'Проверить вручную', color: 'default' },
};

const Section = ({
  title,
  children,
  action,
}: {
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) => {
  const { c } = useTokens();
  return (
    <Box
      component="section"
      aria-label={title}
      sx={{
        p: { xs: 2, sm: 2.5 },
        border: `1px solid ${c.border}`,
        borderRadius: `${radius.lg}px`,
        backgroundColor: c.surface,
      }}
    >
      <Stack
        direction="row"
        spacing={1}
        justifyContent="space-between"
        alignItems="center"
        sx={{ mb: 1.25 }}
      >
        <Typography variant="subtitle2" component="h2" sx={{ fontWeight: 650 }}>
          {title}
        </Typography>
        {action}
      </Stack>
      {children}
    </Box>
  );
};

const VerdictLine = ({ v }: { v: Verdict }) => (
  <Box>
    <Chip size="small" color={TONE[v.tone].color} variant="outlined" label={v.label} />
    {v.note && (
      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>
        {v.note}
      </Typography>
    )}
  </Box>
);

const Requirement = ({ r }: { r: RequirementCheck }) => (
  <Box>
    <Stack direction="row" spacing={1} alignItems="baseline">
      <Chip
        size="small"
        color={TONE[r.kind].color}
        label={TONE[r.kind].label}
        sx={{ flexShrink: 0 }}
      />
      <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>
        {r.requirement}
      </Typography>
    </Stack>
    {r.evidence.slice(0, 2).map((e) => (
      <Typography
        key={e}
        variant="caption"
        color="text.secondary"
        sx={{ display: 'block', pl: 1, mt: 0.25 }}
      >
        «{e}»
      </Typography>
    ))}
    {r.gaps.length > 0 && (
      <Typography variant="caption" color="warning.main" sx={{ display: 'block', pl: 1 }}>
        Не видно в резюме: {r.gaps.join(', ')}
      </Typography>
    )}
  </Box>
);

// ==================== Письмо ====================

const LetterDialog = ({
  job,
  prep,
  resumeId,
  onClose,
}: {
  job: JobDetail;
  prep: JobPrepare;
  resumeId: string | null;
  onClose: () => void;
}) => {
  const [subject, setSubject] = useState(prep.letter.subject);
  const [body, setBody] = useState(prep.letter.body);
  const [notes, setNotes] = useState('');
  const [copied, setCopied] = useState(false);
  const ai = useLetterAI(job.id);
  const add = useAddApplication();
  const update = useUpdateApplication();
  const busy = add.isPending || update.isPending;
  const left = prep.ai.daily_limit - (ai.data?.used_today ?? prep.ai.used_today);
  const saveError = add.error ?? update.error;

  const store = (stage?: 'applied') => {
    const letter = { letter_subject: subject, letter: body };
    if (job.application_id) {
      update.mutate(
        { id: job.application_id, data: { ...letter, ...(stage && { stage }) } },
        { onSuccess: onClose },
      );
    } else {
      add.mutate(
        { posting_id: job.id, stage: stage ?? 'planned', resume_id: resumeId, ...letter },
        { onSuccess: onClose },
      );
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${subject}\n\n${body}`);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const mailto = prep.email
    ? `mailto:${prep.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
    : null;

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md">
      <DialogTitle>Письмо работодателю</DialogTitle>
      <DialogContent>
        <Stack spacing={1.5} sx={{ pt: 1 }}>
          {prep.email && (
            <Alert severity="info">
              В вакансии указан адрес для отклика: <b>{prep.email}</b>
            </Alert>
          )}
          <TextField
            size="small"
            label="Тема"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            slotProps={{ htmlInput: { maxLength: 300 } }}
          />
          <TextField
            multiline
            minRows={10}
            maxRows={22}
            label="Текст"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            slotProps={{ htmlInput: { maxLength: 10_000 } }}
          />
          <Box sx={{ p: 1.5, borderRadius: 1, border: 1, borderColor: 'divider' }}>
            {prep.ai.enabled ? (
              <Stack spacing={1}>
                <TextField
                  size="small"
                  label="Пожелания к письму (необязательно)"
                  placeholder="Например: короче, акцент на Kafka"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  slotProps={{ htmlInput: { maxLength: 1000 } }}
                />
                <Stack direction="row" spacing={1.5} alignItems="center" useFlexGap flexWrap="wrap">
                  <Button
                    variant="outlined"
                    startIcon={<AutoAwesomeOutlined />}
                    disabled={ai.isPending || left <= 0}
                    onClick={() =>
                      ai.mutate(
                        { resume_id: resumeId, notes },
                        {
                          onSuccess: (r) => {
                            setSubject(r.subject);
                            setBody(r.body);
                          },
                        },
                      )
                    }
                  >
                    {ai.isPending ? 'ИИ пишет…' : 'Улучшить с ИИ'}
                  </Button>
                  <Typography variant="caption" color="text.secondary">
                    Осталось сегодня: {Math.max(0, left)} из {prep.ai.daily_limit}. ИИ берёт только
                    факты из резюме — проверьте текст перед отправкой.
                  </Typography>
                </Stack>
                {ai.isError && (
                  <Alert severity="warning">
                    {errorText(ai.error, 'ИИ не ответил, попробуйте позже')}
                  </Alert>
                )}
              </Stack>
            ) : (
              <Typography variant="caption" color="text.secondary">
                Улучшение с ИИ появится, когда администратор включит «ИИ-проверку».
              </Typography>
            )}
          </Box>
          {saveError && (
            <Alert severity="error">{errorText(saveError, 'Не удалось сохранить письмо')}</Alert>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap', gap: 1 }}>
        <Button startIcon={<ContentCopy />} onClick={copy}>
          {copied ? 'Скопировано' : 'Копировать'}
        </Button>
        {mailto && (
          <Button startIcon={<MailOutline />} href={mailto}>
            Открыть в почте
          </Button>
        )}
        <Box sx={{ flex: 1 }} />
        <Button onClick={onClose}>Закрыть</Button>
        <Button variant="outlined" disabled={busy} onClick={() => store()}>
          Сохранить в трекер
        </Button>
        <Button variant="contained" disabled={busy} onClick={() => store('applied')}>
          Я отправил
        </Button>
      </DialogActions>
    </Dialog>
  );
};

// ==================== Адаптация резюме ====================

const TailorDialog = ({
  job,
  prep,
  onClose,
}: {
  job: JobDetail;
  prep: JobPrepare;
  onClose: () => void;
}) => {
  const resumes = useResumes();
  const save = useSaveResume();
  const [picked, setPicked] = useState<boolean[]>(() => prep.tailor.map(() => true));
  const resume = resumes.data?.find((r) => r.id === prep.resume?.id);
  const edits = prep.tailor.filter((_, i) => picked[i]);
  const preview = useMemo(() => (resume ? applyEdits(resume.text, edits) : ''), [resume, edits]);
  const title = `${resume?.title ?? 'Резюме'} · ${job.company}`.slice(0, 120);

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="lg">
      <DialogTitle>Адаптировать резюме под вакансию</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          Правки только переставляют и выделяют то, что уже написано в «{prep.resume?.title}». Новые
          факты не добавляются.
        </Typography>
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' } }}>
          <Stack spacing={1}>
            {prep.tailor.map((e, i) => (
              <FormControlLabel
                key={`${e.at}-${i}`}
                sx={{ alignItems: 'flex-start' }}
                control={
                  <Checkbox
                    size="small"
                    checked={picked[i]}
                    onChange={(ev) =>
                      setPicked((p) => p.map((v, j) => (j === i ? ev.target.checked : v)))
                    }
                  />
                }
                label={
                  <Box sx={{ pt: 0.75 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {e.title}
                    </Typography>
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      sx={{ display: 'block', overflowWrap: 'anywhere' }}
                    >
                      {e.after}
                    </Typography>
                    {e.requirement && (
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        sx={{ display: 'block' }}
                      >
                        Под требование: {e.requirement}
                      </Typography>
                    )}
                  </Box>
                }
              />
            ))}
          </Stack>
          <TextField
            multiline
            minRows={14}
            maxRows={26}
            label="Предпросмотр"
            value={resume ? preview : 'Загрузка…'}
            slotProps={{ htmlInput: { readOnly: true }, inputLabel: { shrink: true } }}
          />
        </Box>
        {save.isError && (
          <Alert severity="error" sx={{ mt: 1.5 }}>
            {errorText(save.error, 'Не удалось сохранить версию')}
          </Alert>
        )}
        {save.isSuccess && (
          <Alert severity="success" sx={{ mt: 1.5 }}>
            Сохранено как новая версия «{save.data.title}».{' '}
            <Link component={RouterLink} to="/jobs/resume">
              К резюме
            </Link>
          </Alert>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Закрыть</Button>
        <Button
          variant="contained"
          disabled={!resume || edits.length === 0 || save.isPending || save.isSuccess}
          onClick={() => save.mutate({ data: { title, text: preview } })}
        >
          Сохранить как новую версию
        </Button>
      </DialogActions>
    </Dialog>
  );
};

// ==================== Собеседование ====================

const Interview = ({ prep }: { prep: JobPrepare }) => {
  const plan = prep.plan;
  return (
    <Section title={`Подготовка к собеседованию · ${plan.track}`}>
      <Stack spacing={1.75}>
        {plan.published ? (
          <Box>
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              Процесс от работодателя · {plan.published.scope}
            </Typography>
            <Box component="ol" sx={{ m: 0, mt: 0.5, pl: 2.5 }}>
              {plan.published.stages.map((s) => (
                <Typography key={s} component="li" variant="body2">
                  {s}
                </Typography>
              ))}
            </Box>
            {plan.published.url && (
              <Link
                href={plan.published.url}
                target="_blank"
                rel="noopener noreferrer"
                variant="caption"
              >
                Страница компании о собеседованиях
              </Link>
            )}
          </Box>
        ) : (
          <Typography variant="body2" color="text.secondary">
            Работодатель не публикует свой процесс — ниже тренировочный план по направлению
            вакансии.
          </Typography>
        )}
        <Box component="ol" sx={{ m: 0, pl: 2.5, display: 'grid', gap: 1 }}>
          {plan.steps.map((s) => (
            <li key={s.title}>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                {s.title}
              </Typography>
              <Typography variant="body2">{s.question}</Typography>
              <Typography variant="caption" color="text.secondary">
                {s.check}
              </Typography>
            </li>
          ))}
        </Box>
        {plan.topics.length > 0 && (
          <Box>
            <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>
              Темы из стека вакансии
            </Typography>
            <Stack spacing={1}>
              {plan.topics.map((t) => (
                <Box key={t.topic}>
                  <Typography variant="body2">
                    <b>{t.topic}.</b> {t.question}{' '}
                    <Link
                      component={RouterLink}
                      to={`/questions?q=${encodeURIComponent(t.search)}`}
                    >
                      Вопросы по теме
                    </Link>
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {t.check}
                  </Typography>
                </Box>
              ))}
            </Stack>
          </Box>
        )}
        <Typography variant="caption" color="text.secondary">
          Что показать: {plan.evidence}
        </Typography>
        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
          {plan.company && plan.company.questions > 0 && (
            <Button
              size="small"
              variant="contained"
              component={RouterLink}
              to={`/companies/${plan.company.id}/questions`}
            >
              Вопросы {plan.company.name} ({plan.company.questions})
            </Button>
          )}
          <Button
            size="small"
            variant="outlined"
            endIcon={<OpenInNew fontSize="small" />}
            href={plan.links.levels_url}
            target="_blank"
            rel="noopener noreferrer"
          >
            Зарплаты на Levels.fyi
          </Button>
          <Button
            size="small"
            variant="outlined"
            endIcon={<OpenInNew fontSize="small" />}
            href={plan.links.h1b_url}
            target="_blank"
            rel="noopener noreferrer"
          >
            Визы H1B
          </Button>
        </Stack>
      </Stack>
    </Section>
  );
};

// ==================== Панель ====================

/** Разбор вакансии под резюме: требования, найм из РФ, совет, письмо, адаптация, собеседование. */
export const PreparePanel = ({ job }: { job: JobDetail }) => {
  const [resumeId, setResumeId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'letter' | 'tailor' | null>(null);
  const query = usePrepare(job.id, resumeId);

  if (query.isPending) return <Skeleton variant="rounded" height={220} />;
  if (query.isError) return <Alert severity="error">Не удалось разобрать вакансию.</Alert>;
  const prep = query.data;
  const chosen = prep.resume?.id ?? null;

  return (
    <Stack spacing={2}>
      <Section
        title="Подготовка отклика"
        action={
          job.resumes.length > 1 && (
            <FormControl size="small" sx={{ minWidth: 220 }}>
              <InputLabel id="prep-resume">Версия резюме</InputLabel>
              <Select
                labelId="prep-resume"
                label="Версия резюме"
                value={chosen ?? ''}
                onChange={(e) => setResumeId(e.target.value || null)}
              >
                {job.resumes.map((r) => (
                  <MenuItem key={r.resume_id} value={r.resume_id}>
                    {r.title}
                    {r.resume_id === prep.best_resume_id ? ' · лучшее совпадение' : ''}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          )
        }
      >
        <Stack spacing={2}>
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' } }}>
            <Box>
              <Typography variant="caption" color="text.secondary">
                Резюме против требований
              </Typography>
              <VerdictLine v={prep.resume_verdict} />
            </Box>
            <Box>
              <Typography variant="caption" color="text.secondary">
                Найм кандидата из РФ
              </Typography>
              <VerdictLine v={prep.hiring} />
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ display: 'block', mt: 0.5 }}
              >
                {prep.scope.label}
                {prep.scope.quote && `: «${prep.scope.quote}»`}
                {prep.countries.length > 0 && ` · ${prep.countries.join(', ')}`}
              </Typography>
            </Box>
          </Box>

          {prep.requirements.length > 0 ? (
            <Stack spacing={1}>
              {prep.requirements.map((r) => (
                <Requirement key={r.requirement} r={r} />
              ))}
            </Stack>
          ) : (
            <Typography variant="body2" color="text.secondary">
              В тексте вакансии не нашлось списка требований — сверьте резюме с описанием вручную.
            </Typography>
          )}

          {prep.advice.length > 0 && (
            <Box>
              <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>
                Перед отправкой
              </Typography>
              <Stack spacing={0.75}>
                {prep.advice.map((a) => (
                  <Typography key={a.requirement} variant="body2">
                    <Box component="span" sx={{ color: 'text.secondary' }}>
                      {a.requirement}:
                    </Box>{' '}
                    {a.action}
                  </Typography>
                ))}
              </Stack>
            </Box>
          )}

          <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
            <Button
              variant="contained"
              startIcon={<MailOutline />}
              onClick={() => setDialog('letter')}
            >
              {prep.letter_saved ? 'Письмо (сохранено)' : 'Письмо работодателю'}
            </Button>
            {prep.tailor.length > 0 && (
              <Button
                variant="outlined"
                startIcon={<EditNoteOutlined />}
                onClick={() => setDialog('tailor')}
              >
                Адаптировать резюме
              </Button>
            )}
            {!prep.resume && (
              <Button component={RouterLink} to="/jobs/resume">
                Добавить резюме
              </Button>
            )}
          </Stack>
        </Stack>
      </Section>
      <Interview prep={prep} />
      {dialog === 'letter' && (
        <LetterDialog job={job} prep={prep} resumeId={chosen} onClose={() => setDialog(null)} />
      )}
      {dialog === 'tailor' && (
        <TailorDialog job={job} prep={prep} onClose={() => setDialog(null)} />
      )}
    </Stack>
  );
};
