import { useState } from 'react';
import { Box, FormControl, InputLabel, MenuItem, Select, Stack, Typography } from '@mui/material';
import { radius, useTokens } from '../../theme/tokens';
import { useFunnel } from '../../queries/jobs';

const Filter = ({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
}) => {
  const id = `funnel-${label}`;
  return (
    <FormControl size="small" sx={{ minWidth: 160 }}>
      <InputLabel id={id}>{label}</InputLabel>
      <Select labelId={id} label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        <MenuItem value="">все</MenuItem>
        {options.map((o) => (
          <MenuItem key={o.value} value={o.value}>
            {o.label}
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  );
};

const plain = (values: string[]) => values.map((v) => ({ value: v, label: v }));

/** Воронка отправленных откликов: до какого этапа дошли, с фильтрами. */
export const Funnel = () => {
  const { c } = useTokens();
  const [country, setCountry] = useState('');
  const [source, setSource] = useState('');
  const [resume, setResume] = useState('');
  const funnel = useFunnel({
    ...(country && { country }),
    ...(source && { source }),
    ...(resume && { resume_id: resume }),
  });
  const data = funnel.data;
  const filtered = !!(country || source || resume);
  if (!data || (data.total === 0 && !filtered)) return null;
  const top = Math.max(1, data.stages[0]?.count ?? 0);

  return (
    <Box
      component="section"
      aria-label="Воронка откликов"
      sx={{
        p: { xs: 2, sm: 2.5 },
        border: `1px solid ${c.border}`,
        borderRadius: `${radius.lg}px`,
        backgroundColor: c.surface,
      }}
    >
      <Stack
        direction={{ xs: 'column', md: 'row' }}
        spacing={1.5}
        justifyContent="space-between"
        alignItems={{ md: 'center' }}
        sx={{ mb: 2 }}
      >
        <Typography variant="subtitle2" component="h2" sx={{ fontWeight: 650 }}>
          Воронка: {data.total} отправлено
        </Typography>
        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
          <Filter
            label="Страна"
            value={country}
            options={plain(data.countries)}
            onChange={setCountry}
          />
          <Filter
            label="Источник"
            value={source}
            options={plain(data.sources)}
            onChange={setSource}
          />
          {data.resumes.length > 0 && (
            <Filter label="Резюме" value={resume} options={data.resumes} onChange={setResume} />
          )}
        </Stack>
      </Stack>
      <Stack spacing={1}>
        {data.stages.map((s, i) => {
          const prev = i === 0 ? null : data.stages[i - 1].count;
          return (
            <Box
              key={s.key}
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '110px 1fr', sm: '140px 1fr 90px' },
                gap: 1.5,
                alignItems: 'center',
              }}
            >
              <Typography variant="body2">{s.label}</Typography>
              <Box
                sx={{
                  height: 22,
                  borderRadius: 1,
                  backgroundColor: c.accentSoft,
                  overflow: 'hidden',
                }}
              >
                <Box
                  role="meter"
                  aria-label={s.label}
                  aria-valuenow={s.count}
                  aria-valuemin={0}
                  aria-valuemax={top}
                  sx={{
                    height: '100%',
                    width: `${(s.count / top) * 100}%`,
                    minWidth: s.count ? 22 : 0,
                    backgroundColor: c.accent,
                    color: c.onAccent,
                    // Без отступа у нуля: иначе пустой этап выглядит как маленький столбик
                    px: s.count ? 0.75 : 0,
                    fontSize: 12,
                    lineHeight: '22px',
                  }}
                >
                  {s.count || ''}
                </Box>
              </Box>
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ display: { xs: 'none', sm: 'block' } }}
              >
                {prev ? `${Math.round((s.count / prev) * 100)}% от пред.` : ''}
              </Typography>
            </Box>
          );
        })}
      </Stack>
    </Box>
  );
};
