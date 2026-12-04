import { Box, Button, ButtonBase, LinearProgress, Stack, Tooltip, Typography } from '@mui/material';
import {
  PlayArrowRounded as PlayArrowIcon,
  ReplayRounded as ReplayIcon,
  PlaylistPlayRounded as NewIcon,
  ShuffleRounded as ShuffleIcon,
} from '@mui/icons-material';
import { MasteryIcon } from '../../components/ui/Mastery';
import { useMasteryColor } from '../../components/ui/masteryLevels';
import { radius, useTokens } from '../../theme/tokens';
import { getDifficultyColors } from '../../utils/difficulty';
import type { Company } from '../../types';
import { CompanyLogo } from '../CompaniesPage/CompanyLogo';
import { STATUS_LABEL, type CompanyStatus, type LevelCounts } from './companyView';

const DIFFICULTY_PLURAL: Record<string, string> = {
  easy: 'Лёгкие',
  medium: 'Средние',
  hard: 'Сложные',
};
const LEVELS = ['passed', 'partial', 'failed', 'new'] as const;

interface CompanyHeroProps {
  company: Company;
  counts: LevelCounts;
  byDifficulty: { difficulty: string; total: number; passed: number }[];
  /** Прогресс ещё не загружен или не загрузился: разбивку и быстрые старты не показываем. */
  progressReady: boolean;
  status: CompanyStatus;
  onStatus: (status: CompanyStatus) => void;
  onStart: () => void;
  onQuick: (kind: 'weak' | 'unpassed' | 'all') => void;
  startDisabled: boolean;
}

/** Шапка компании: описание, разбивка прогресса по уровням и сложности, старт собеседования. */
export const CompanyHero = ({
  company,
  counts,
  byDifficulty,
  progressReady,
  status,
  onStatus,
  onStart,
  onQuick,
  startDisabled,
}: CompanyHeroProps) => {
  const { c, mode } = useTokens();
  const color = useMasteryColor();
  const { total, passed, partial, failed } = counts;
  const weak = partial + failed;
  const unpassed = total - passed;
  const percent = total ? Math.round((passed / total) * 100) : 0;
  const levelColor = (level: (typeof LEVELS)[number]) =>
    level === 'new' ? c.textSubtle : color(level).fg;

  return (
    <Box
      sx={{
        mb: 3,
        border: `1px solid ${c.border}`,
        borderRadius: `${radius.lg}px`,
        bgcolor: c.panel,
        display: 'grid',
        gridTemplateColumns: { xs: 'minmax(0,1fr)', md: 'minmax(0,1fr) minmax(300px, 36%)' },
        overflow: 'hidden',
      }}
    >
      <Stack spacing={2} sx={{ p: { xs: 2, md: 3 }, minWidth: 0, justifyContent: 'space-between' }}>
        <Stack direction="row" spacing={2} alignItems="flex-start">
          <CompanyLogo company={company} size={64} />
          <Box sx={{ minWidth: 0 }}>
            <Typography
              component="h1"
              sx={{
                fontSize: { xs: '1.8rem', md: '2.5rem' },
                lineHeight: 1.05,
                fontWeight: 750,
                letterSpacing: '-.04em',
                overflowWrap: 'anywhere',
              }}
            >
              {company.name}
            </Typography>
            {company.description && (
              <Typography
                variant="body2"
                color="text.secondary"
                sx={{ mt: 1, maxWidth: '60ch', overflowWrap: 'anywhere' }}
              >
                {company.description}
              </Typography>
            )}
          </Box>
        </Stack>
        {progressReady && byDifficulty.length > 0 && (
          <Stack direction="row" gap={1} flexWrap="wrap" aria-label="Пройдено по сложности">
            {byDifficulty.map((d) => {
              const fg = getDifficultyColors(d.difficulty, mode).fg;
              const ratio = d.total ? d.passed / d.total : 0;
              return (
                <Box
                  key={d.difficulty}
                  sx={{
                    minWidth: 108,
                    px: 1.25,
                    py: 0.75,
                    border: `1px solid ${c.border}`,
                    borderRadius: `${radius.md}px`,
                    bgcolor: c.surface,
                  }}
                >
                  <Stack
                    direction="row"
                    justifyContent="space-between"
                    alignItems="baseline"
                    gap={1}
                  >
                    <Typography variant="caption" sx={{ color: fg, fontWeight: 600 }}>
                      {DIFFICULTY_PLURAL[d.difficulty]}
                    </Typography>
                    <Typography
                      variant="caption"
                      sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}
                    >
                      {d.passed}/{d.total}
                    </Typography>
                  </Stack>
                  <Box
                    sx={{
                      mt: 0.5,
                      height: 3,
                      borderRadius: 2,
                      bgcolor: c.track,
                      overflow: 'hidden',
                    }}
                  >
                    <Box sx={{ width: `${ratio * 100}%`, height: '100%', bgcolor: fg }} />
                  </Box>
                </Box>
              );
            })}
          </Stack>
        )}
      </Stack>

      <Box
        sx={{
          p: 2,
          bgcolor: c.panelHead,
          borderLeft: { md: `1px solid ${c.border}` },
          borderTop: { xs: `1px solid ${c.border}`, md: 0 },
          display: 'flex',
          flexDirection: 'column',
          gap: 1.25,
        }}
      >
        <Stack direction="row" justifyContent="space-between" alignItems="baseline" gap={2}>
          <Typography variant="caption" color="text.secondary">
            Прогресс
          </Typography>
          <Typography variant="caption" sx={{ fontWeight: 700 }}>
            {passed} из {total}
            {total > 0 && (
              <Box component="span" sx={{ color: c.textMuted, fontWeight: 500 }}>
                {' '}
                · {percent}%
              </Box>
            )}
          </Typography>
        </Stack>
        {progressReady && total > 0 ? (
          <>
            <Box
              role="img"
              aria-label={`Прошёл ${passed}, частично ${partial}, не прошёл ${failed}, не начато ${counts.new} из ${total}`}
              sx={{
                display: 'flex',
                height: 8,
                borderRadius: 4,
                overflow: 'hidden',
                bgcolor: c.track,
                gap: '2px',
              }}
            >
              {(['passed', 'partial', 'failed'] as const).map((level) =>
                counts[level] ? (
                  <Box
                    key={level}
                    sx={{ flex: `${counts[level]} 0 0`, bgcolor: color(level).fg }}
                  />
                ) : null,
              )}
              {counts.new > 0 && <Box sx={{ flex: `${counts.new} 0 0` }} />}
            </Box>
            <Box
              sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 0.5 }}
            >
              {LEVELS.map((level) => {
                const active = status === level;
                return (
                  <ButtonBase
                    key={level}
                    aria-pressed={active}
                    aria-label={`${STATUS_LABEL[level]}: ${counts[level]}. ${active ? 'Показать все вопросы' : 'Показать только их'}`}
                    disabled={!counts[level] && !active}
                    onClick={() => onStatus(active ? '' : level)}
                    sx={{
                      justifyContent: 'space-between',
                      gap: 1,
                      px: 1,
                      py: 0.5,
                      borderRadius: `${radius.sm}px`,
                      border: `1px solid ${active ? c.accentBorder : 'transparent'}`,
                      bgcolor: active ? c.accentSoft : 'transparent',
                      color: c.text,
                      '&:hover': { bgcolor: c.surfaceHover },
                      '&.Mui-disabled': { opacity: 0.5 },
                      '&:focus-visible': { outline: `2px solid ${c.accent}` },
                    }}
                  >
                    <Stack direction="row" spacing={0.75} alignItems="center" sx={{ minWidth: 0 }}>
                      <MasteryIcon
                        level={level === 'new' ? null : level}
                        sx={{ fontSize: 15, color: levelColor(level) }}
                      />
                      <Typography variant="caption" noWrap>
                        {STATUS_LABEL[level]}
                      </Typography>
                    </Stack>
                    <Typography
                      variant="caption"
                      sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}
                    >
                      {counts[level]}
                    </Typography>
                  </ButtonBase>
                );
              })}
            </Box>
          </>
        ) : (
          <LinearProgress
            variant="determinate"
            value={percent}
            aria-label={`Пройдено ${passed} из ${total}`}
            sx={{
              height: 5,
              bgcolor: c.track,
              '& .MuiLinearProgress-bar': { backgroundColor: c.accent },
            }}
          />
        )}
        <Button
          variant="contained"
          fullWidth
          startIcon={<PlayArrowIcon />}
          disabled={startDisabled}
          onClick={onStart}
          sx={{ bgcolor: c.accent, color: c.onAccent, '&:hover': { bgcolor: c.accentHover } }}
        >
          Начать собеседование
        </Button>
        {progressReady && total > 0 && (
          <Stack direction="row" gap={1}>
            {weak > 0 && (
              <Tooltip
                describeChild
                title="Собеседование только по вопросам «Частично» и «Не прошёл»"
              >
                <Button
                  size="small"
                  variant="outlined"
                  fullWidth
                  startIcon={<ReplayIcon />}
                  onClick={() => onQuick('weak')}
                >
                  Слабые · {weak}
                </Button>
              </Tooltip>
            )}
            {unpassed > 0 && unpassed !== weak && (
              <Tooltip describeChild title="До 10 случайных вопросов, которые ещё не пройдены">
                <Button
                  size="small"
                  variant="outlined"
                  fullWidth
                  startIcon={<NewIcon />}
                  onClick={() => onQuick('unpassed')}
                >
                  Непройденные · {unpassed}
                </Button>
              </Tooltip>
            )}
            {unpassed === 0 && (
              <Tooltip describeChild title="Все вопросы вразброс — проверить, что не забылось">
                <Button
                  size="small"
                  variant="outlined"
                  fullWidth
                  startIcon={<ShuffleIcon />}
                  onClick={() => onQuick('all')}
                >
                  Повторить всё · {total}
                </Button>
              </Tooltip>
            )}
          </Stack>
        )}
      </Box>
    </Box>
  );
};
