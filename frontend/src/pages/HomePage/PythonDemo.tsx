import { useState } from 'react';
import { Box, Button, Typography } from '@mui/material';
import { ChevronRight, DataObject, PlayArrowRounded } from '@mui/icons-material';
import { fonts } from '../../theme/tokens';

const examples = {
  mutation: {
    label: 'Изменение',
    line: 'items.append(3)',
    output: '[1, 2, 3]',
    explanation: 'append меняет сам список. И аргумент, и переменная вызывающего кода указывают на этот объект.',
  },
  assignment: {
    label: 'Переназначение',
    line: 'items = [1, 2, 3]',
    output: '[1, 2]',
    explanation: 'Присваивание меняет локальную ссылку items. Переменная data всё ещё указывает на старый список.',
  },
};

type Example = keyof typeof examples;

export const PythonDemo = () => {
  const [example, setExample] = useState<Example>('mutation');
  const [expanded, setExpanded] = useState(false);
  const current = examples[example];

  return (
    <Box
      component="section"
      aria-label="Интерактивный пример Python"
      sx={{
        position: 'relative', zIndex: 1, minWidth: 0, borderRadius: '20px',
        background: '#26231e', color: '#fcf5e8', border: '1px solid #645140',
        boxShadow: '0 1px 0 #866b4d inset, 0 16px 36px #301b1745, 0 46px 100px #301b1766',
      }}
    >
      <Box
        sx={{
          display: 'flex', alignItems: 'center', gap: 1.25, px: { xs: 2, sm: 3 }, py: 1.75,
          borderBottom: '1px solid #453b30', borderRadius: '20px 20px 0 0',
          background: 'linear-gradient(110deg, #3e352c, #27231e)',
        }}
      >
        <DataObject aria-hidden sx={{ fontSize: 20, color: '#edb68a' }} />
        <Typography sx={{ fontFamily: fonts.mono, fontSize: '0.8rem', color: '#fcf2e5' }}>interview.py</Typography>
        <Typography sx={{ ml: 'auto', fontSize: '0.76rem', color: '#d0bcaa' }}>Python</Typography>
      </Box>

      <Box sx={{ p: { xs: 2, sm: 3 } }}>
        <Typography component="h2" sx={{ fontWeight: 650, fontSize: { xs: '1.13rem', md: '1.38rem' }, lineHeight: 1.3, mb: 1.75 }}>
          Что выведет print(data)?
        </Typography>
        <Box role="group" aria-label="Вариант кода" sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, mb: 1.5 }}>
          {(Object.keys(examples) as Example[]).map((id) => (
            <Button
              key={id}
              size="small"
              aria-pressed={example === id}
              onClick={() => {
                if (example === id) return;
                setExample(id);
                setExpanded(false);
              }}
              sx={{
                color: example === id ? '#fcf0dc' : '#d0bcaa',
                bgcolor: example === id ? '#553b2b' : 'transparent',
                border: '1px solid', borderColor: example === id ? '#ad7953' : '#645140',
                px: 1, minHeight: 34, fontSize: '0.76rem',
                '&:hover': { bgcolor: '#624a35' }, '&.Mui-focusVisible': { outline: '2px solid #edb68a', outlineOffset: 2 },
              }}
            >
              {examples[id].label}
            </Button>
          ))}
        </Box>

        <Box
          component="pre"
          sx={{
            m: 0, p: { xs: 1.5, sm: 2 }, borderRadius: '12px', border: '1px solid #453b30',
            bgcolor: '#1b1916', fontFamily: fonts.mono, fontSize: { xs: '0.75rem', sm: '0.85rem' },
            lineHeight: 1.65, display: 'grid', rowGap: 0.15, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere',
          }}
        >
          <Box component="code" sx={{ font: 'inherit' }}>
            <Box component="span" sx={{ color: '#f2b985' }}>def</Box>{' '}
            <Box component="span" sx={{ color: '#b0e1ad' }}>update</Box>(items):{'\n'}
            <Box component="span" sx={{ color: '#f0ce99' }}>{'    '}{current.line}</Box>{'\n\n'}
            data = [1, 2]{'\n'}update(data){'\n'}<Box component="span" sx={{ color: '#b0e1ad' }}>print</Box>(data)
          </Box>
        </Box>

        <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.5, mt: 2 }}>
          <Button
            aria-expanded={expanded}
            aria-controls="demo-answer"
            startIcon={<PlayArrowRounded />}
            onClick={() => setExpanded(!expanded)}
            sx={{
              minHeight: 40, px: 1.5, color: '#2d1f15', bgcolor: '#f1ba89', border: '1px solid #f9c59a',
              '&:hover': { bgcolor: '#f8cda7', borderColor: '#f8cda7' },
              '&.Mui-focusVisible': { outline: '2px solid #fde2c7', outlineOffset: 2 },
            }}
          >
            {expanded ? 'Скрыть разбор' : 'Показать разбор'}
          </Button>
          <Box component="span" aria-live="polite" sx={{ display: 'flex', alignItems: 'center', fontFamily: fonts.mono, fontSize: '0.85rem', color: '#a8eacb' }}>
            {expanded && <><ChevronRight aria-hidden fontSize="small" />{current.output}</>}
          </Box>
        </Box>
        <Typography id="demo-answer" hidden={!expanded} sx={{ mt: 1.5, color: '#e0caba', fontSize: '0.9rem' }}>
          {current.explanation}
        </Typography>
      </Box>
    </Box>
  );
};
