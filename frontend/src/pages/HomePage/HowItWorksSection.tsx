import { Box, Stack, Typography } from '@mui/material';
import { ChecklistRounded, DataObject, TuneRounded } from '@mui/icons-material';
import { useTokens } from '../../theme/tokens';

const steps = [
  { title: 'Выберите тему', body: 'Начните с языка, базы данных или компании.', icon: TuneRounded },
  { title: 'Сформулируйте ответ', body: 'Объясните ход мысли своими словами или на примере.', icon: DataObject },
  { title: 'Сверьтесь с разбором', body: 'Отметьте пройденное и вернитесь к сложным вопросам.', icon: ChecklistRounded },
];

export const HowItWorksSection = () => {
  const { c, mode, shadow } = useTokens();

  return (
    <Box component="section" aria-labelledby="preparation-heading">
      <Typography id="preparation-heading" variant="h2" sx={{ mb: { xs: 2, sm: 3 } }}>
        Как проходит подготовка
      </Typography>
      <Box
        component="ol"
        sx={{
          m: 0, p: { xs: 1, md: 1.25 }, display: 'grid', listStyle: 'none', gap: 1,
          gridTemplateColumns: { xs: '1fr', md: 'repeat(3, minmax(0, 1fr))' },
          border: `1px solid ${c.border}`, borderRadius: '20px',
          bgcolor: mode === 'dark' ? '#241d17' : '#f0e5d7',
        }}
      >
        {steps.map(({ title, body, icon: Icon }) => (
          <Stack
            key={title}
            component="li"
            direction="row"
            alignItems="flex-start"
            spacing={1.5}
            sx={{ minWidth: 0, p: { xs: 1.5, md: 2 }, borderRadius: '13px', bgcolor: c.surface, boxShadow: shadow.sm }}
          >
            <Box
              sx={{
                display: 'grid', placeItems: 'center', width: 40, height: 40, flexShrink: 0,
                borderRadius: '11px', border: `1px solid ${c.accentBorder}`, bgcolor: c.accentSoft, color: c.accent,
              }}
            >
              <Icon fontSize="small" aria-hidden />
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Typography component="h3" sx={{ fontWeight: 700, lineHeight: 1.35 }}>{title}</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, overflowWrap: 'anywhere' }}>{body}</Typography>
            </Box>
          </Stack>
        ))}
      </Box>
    </Box>
  );
};
