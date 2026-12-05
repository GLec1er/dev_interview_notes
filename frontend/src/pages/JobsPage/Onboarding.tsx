import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Chip,
  Skeleton,
  Stack,
  Step,
  StepLabel,
  Stepper,
  Typography,
} from '@mui/material';
import { ArrowForward, CheckCircleOutline, DescriptionOutlined } from '@mui/icons-material';
import { radius, useTokens } from '../../theme/tokens';
import { useJobsFeed, useMatchProfile, useResumes, useSaveMatchProfile } from '../../queries/jobs';
import type { MatchProfile, Region, RoleGroup, Workplace } from '../../types/jobs';
import { errorText } from '../BillingPage/format';
import { CountryMap } from './CountryMap';
import { useJobFilters } from './filters';
import { DEFAULT_FILTERS, REGIONS, ROLE_SHORT, WORKPLACES, countryName, fullDate } from './format';
import { ResumeEditor } from './ResumesTab';
import { ToggleChip } from './ToggleChip';

const STEPS = ['Резюме', 'Пожелания', 'Вакансии'];
const EMPTY: MatchProfile = { countries: [], regions: [], workplace: [], roles: [] };

const ROLE_HINT: Record<RoleGroup, string> = {
  backend: 'сервисы и API',
  platform: 'инфраструктура, DevTools',
  data: 'пайплайны, хранилища',
  'applied-ai': 'LLM, RAG, ML в продукте',
};

// Без «Удалённо»: удалёнка из любой страны — отдельный выбор
const GEO = REGIONS.filter((r) => r.value !== 'remote');
// Для карты в вопросе — все открытые вакансии, без подбора и фильтров
const ALL = { ...DEFAULT_FILTERS, personal: false, sort: 'score' as const };

const toggle = <T,>(list: T[], v: T) =>
  list.includes(v) ? list.filter((x) => x !== v) : [...list, v];

const Pick = ({
  label,
  hint,
  on,
  onClick,
}: {
  label: string;
  hint?: string;
  on: boolean;
  onClick: () => void;
}) => <ToggleChip label={hint ? `${label} · ${hint}` : label} on={on} onClick={onClick} />;

const Question = ({
  n,
  title,
  hint,
  children,
}: {
  n: number;
  title: string;
  hint: string;
  children: ReactNode;
}) => {
  const { c } = useTokens();
  return (
    <Box
      component="section"
      aria-label={title}
      sx={{
        p: { xs: 2, md: 2.5 },
        border: `1px solid ${c.border}`,
        borderRadius: `${radius.lg}px`,
        backgroundColor: c.surface,
      }}
    >
      <Typography variant="subtitle1" sx={{ fontWeight: 650 }}>
        {n}. {title}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        {hint}
      </Typography>
      {children}
    </Box>
  );
};

/** Шаг 1: резюме — по нему считается совпадение и сортируется лента. */
const ResumeStep = ({ onNext }: { onNext: () => void }) => {
  const { c } = useTokens();
  const resumes = useResumes();
  if (resumes.isPending) return <Skeleton variant="rounded" height={220} />;
  const primary = resumes.data?.find((r) => r.is_primary) ?? resumes.data?.[0];

  if (primary) {
    return (
      <Stack spacing={2} sx={{ maxWidth: 720 }}>
        <Box
          sx={{
            display: 'flex',
            gap: 1.5,
            alignItems: 'flex-start',
            p: 2,
            border: `1px solid ${c.border}`,
            borderRadius: `${radius.lg}px`,
            backgroundColor: c.surface,
          }}
        >
          <CheckCircleOutline color="success" />
          <Box>
            <Typography variant="subtitle2">Резюме «{primary.title}» уже загружено</Typography>
            <Typography variant="body2" color="text.secondary">
              Обновлено {fullDate(primary.updated_at)} · навыков найдено: {primary.skills.length}.
              Поменять его можно во вкладке «Резюме».
            </Typography>
          </Box>
        </Box>
        <Box>
          <Button variant="contained" endIcon={<ArrowForward />} onClick={onNext}>
            Дальше
          </Button>
        </Box>
      </Stack>
    );
  }

  return (
    <Stack spacing={2} sx={{ maxWidth: 820 }}>
      <Typography variant="body2" color="text.secondary">
        По резюме мы находим ваши навыки и ставим наверх вакансии, где их больше всего. Хранится
        только текст.
      </Typography>
      <ResumeEditor onSaved={onNext} />
      <Box>
        <Button color="inherit" onClick={onNext}>
          Продолжить без резюме
        </Button>
      </Box>
    </Stack>
  );
};

/** Шаг 2: три вопроса — география, формат, направление. Пустой ответ — «неважно». */
const AnswersStep = ({
  initial,
  onBack,
  onDone,
}: {
  initial: MatchProfile;
  onBack: () => void;
  onDone: (p: MatchProfile) => void;
}) => {
  const { c } = useTokens();
  const [regions, setRegions] = useState<Region[]>(initial.regions);
  const [countries, setCountries] = useState<string[]>(initial.countries);
  const [workplace, setWorkplace] = useState<Workplace[]>(initial.workplace);
  const [roles, setRoles] = useState<RoleGroup[]>(initial.roles);
  const save = useSaveMatchProfile();
  const all = useJobsFeed(ALL, 1);

  const submit = () => {
    const profile = { regions, countries, workplace, roles };
    save.mutate(profile, { onSuccess: () => onDone(profile) });
  };

  return (
    <Stack spacing={2}>
      <Question
        n={1}
        title="Где вы хотите работать?"
        hint="Регионы или конкретные страны на карте. Можно несколько — подойдёт любая из них."
      >
        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" sx={{ mb: 2 }}>
          <Pick
            label="Удалёнка из любой страны"
            on={regions.includes('remote')}
            onClick={() => setRegions((r) => toggle(r, 'remote'))}
          />
          {GEO.map((r) => (
            <Pick
              key={r.value}
              label={r.label}
              on={regions.includes(r.value)}
              onClick={() => setRegions((v) => toggle(v, r.value))}
            />
          ))}
        </Stack>
        {countries.length > 0 && (
          <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" sx={{ mb: 1.5 }}>
            {countries.map((code) => (
              <Chip
                key={code}
                variant="outlined"
                sx={{ borderColor: c.accent, color: c.accent }}
                label={countryName(code)}
                onDelete={() => setCountries((v) => v.filter((x) => x !== code))}
              />
            ))}
          </Stack>
        )}
        {all.data ? (
          <CountryMap
            counts={all.data.countries}
            withoutCountry={all.data.without_country}
            selected={countries}
            onToggle={(code) => setCountries((v) => toggle(v, code))}
            onClear={() => setCountries([])}
          />
        ) : (
          <Skeleton variant="rounded" height={120} />
        )}
      </Question>

      <Question n={2} title="В каком формате?" hint="Не выбрали — подойдёт любой.">
        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
          {WORKPLACES.map((w) => (
            <Pick
              key={w.value}
              label={w.label}
              on={workplace.includes(w.value)}
              onClick={() => setWorkplace((v) => toggle(v, w.value))}
            />
          ))}
        </Stack>
      </Question>

      <Question
        n={3}
        title="Какое направление?"
        hint="Все вакансии — для Python-разработчиков. Не выбрали — покажем все направления."
      >
        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
          {(Object.keys(ROLE_SHORT) as RoleGroup[]).map((r) => (
            <Pick
              key={r}
              label={ROLE_SHORT[r]}
              hint={ROLE_HINT[r]}
              on={roles.includes(r)}
              onClick={() => setRoles((v) => toggle(v, r))}
            />
          ))}
        </Stack>
      </Question>

      {save.isError && (
        <Alert severity="error">{errorText(save.error, 'Не удалось сохранить ответы')}</Alert>
      )}
      <Stack direction="row" spacing={1}>
        <Button onClick={onBack}>Назад</Button>
        <Button
          variant="contained"
          endIcon={<ArrowForward />}
          disabled={save.isPending}
          onClick={submit}
        >
          Показать вакансии
        </Button>
      </Stack>
    </Stack>
  );
};

/** Знакомство с разделом: резюме → три вопроса → подобранная лента. Им же меняется подбор. */
export const Onboarding = () => {
  const navigate = useNavigate();
  const profile = useMatchProfile();
  const resumes = useResumes();
  const skip = useSaveMatchProfile();
  const [, setFilters] = useJobFilters();
  const editing = !!profile.data?.onboarded;
  // Изменение подбора с готовым резюме открывается сразу на вопросах
  const [chosen, setStep] = useState<number | null>(null);
  const step = chosen ?? (editing && resumes.data?.length ? 1 : 0);

  if (profile.isPending || resumes.isPending) return <Skeleton variant="rounded" height={260} />;

  const finish = () => {
    // Лента открывается с подбором и сортировкой по совпадению
    setFilters(DEFAULT_FILTERS);
    navigate('/jobs');
  };
  const justShow = () => {
    if (editing) return navigate('/jobs');
    skip.mutate(EMPTY, { onSuccess: finish });
  };

  return (
    <Stack spacing={3}>
      <Stack
        direction={{ xs: 'column', md: 'row' }}
        spacing={2}
        justifyContent="space-between"
        alignItems={{ md: 'flex-start' }}
      >
        <Box sx={{ maxWidth: 680 }}>
          <Typography variant="h5" component="h2" sx={{ fontWeight: 700 }}>
            {editing ? 'Изменить подбор' : 'Подберём вакансии под вас'}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {editing
              ? 'Ответы можно поменять в любой момент — лента сразу пересортируется.'
              : 'Загрузите резюме и ответьте на три вопроса — займёт минуту. Сверху ленты окажутся вакансии, которые подходят вам больше всего.'}
          </Typography>
        </Box>
        <Button
          variant="outlined"
          color="inherit"
          disabled={skip.isPending}
          onClick={justShow}
          sx={{ flexShrink: 0 }}
        >
          {editing ? 'Отмена' : 'Просто покажите вакансии'}
        </Button>
      </Stack>

      <Stepper activeStep={step} alternativeLabel sx={{ maxWidth: 560 }}>
        {STEPS.map((label) => (
          <Step key={label}>
            <StepLabel>{label}</StepLabel>
          </Step>
        ))}
      </Stepper>

      {skip.isError && (
        <Alert severity="error">{errorText(skip.error, 'Не удалось открыть ленту')}</Alert>
      )}
      {step === 0 ? (
        <>
          <Stack direction="row" spacing={1} alignItems="center">
            <DescriptionOutlined color="primary" />
            <Typography variant="subtitle1" sx={{ fontWeight: 650 }}>
              Шаг 1. Ваше резюме
            </Typography>
          </Stack>
          <ResumeStep onNext={() => setStep(1)} />
        </>
      ) : (
        <AnswersStep initial={profile.data ?? EMPTY} onBack={() => setStep(0)} onDone={finish} />
      )}
    </Stack>
  );
};
