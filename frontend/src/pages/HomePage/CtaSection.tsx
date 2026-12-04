import { useEffect, useRef, useState } from 'react';
import { Box, Button, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { ArrowForward as ArrowForwardIcon } from '@mui/icons-material';
import { BitAvatar } from '../../components/ui/BitAvatar';
import { playBitSound } from '../../components/ui/bitSound';
import type { BitSound } from '../../components/ui/bitSound';
import { bitMove, pickLine } from '../../components/ui/bitVoice';
import type { BitMove } from '../../components/ui/bitVoice';

const POKE_LINES = [
  'Эй, щекотно! Лучше ткни в «К вопросам».',
  'Бип! Я тут, если что.',
  'Ещё раз — и я начну задавать вопросы.',
  'Тыкать в Бита не засчитывается как подготовка.',
];
const HOVER_LINES = ['Жми, я подержу кулачки!', 'Один вопрос — пять минут. Погнали?', 'Вот это настрой!'];

interface CtaSectionProps {
  isAuthenticated: boolean;
}

/**
 * Финальный блок главной с живым Битом: он здоровается, когда до него долистали, подбадривает
 * при наведении на кнопку и отзывается на тычок. Реплика живёт в облачке над ним, а не в шапке.
 */
export const CtaSection = ({ isAuthenticated }: CtaSectionProps) => {
  const ref = useRef<HTMLElement>(null);
  const [line, setLine] = useState<string | null>(null);

  const react = (text: string, sound: BitSound, move: BitMove) => {
    setLine(text);
    playBitSound(sound);
    bitMove(move);
  };

  // долистали до конца главной — Бит здоровается (один раз)
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        react(isAuthenticated ? 'Дочитал до конца? Значит, готов к первому вопросу!' : 'Дочитал до конца? Регистрируйся — и начнём с одного вопроса.', 'cheer', 'hop');
      },
      { threshold: 0.6 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [isAuthenticated]);

  const cheer = () => react(pickLine('cta:hover', HOVER_LINES), 'focus', 'glanceR');

  return (
    <Box
      ref={ref}
      component="section"
      aria-labelledby="home-cta-heading"
      sx={{
        position: 'relative', isolation: 'isolate', overflow: 'hidden', mt: { xs: 3, md: 4 },
        p: { xs: 2, sm: 3, md: 4 }, pt: { xs: 7, sm: 7, md: 7 }, display: 'grid', alignItems: 'center',
        gridTemplateColumns: { xs: 'minmax(0, 1fr) auto', md: 'auto minmax(0, 1fr) auto' },
        gap: { xs: 1.5, sm: 2.5, md: 4 },
        border: '1px solid #6f4a32', borderRadius: '22px', color: '#fcf2e5',
        background: 'radial-gradient(ellipse at 85% 110%, #71482d 0%, #34281d 52%, #25211c 95%)',
        boxShadow: '0 1px 0 #846447 inset, 0 12px 30px #44281926',
        '&::before': {
          content: '""', position: 'absolute', inset: 0, zIndex: -1, pointerEvents: 'none',
          backgroundImage: 'linear-gradient(#efb5811a 1px, transparent 1px), linear-gradient(90deg, #efb5811a 1px, transparent 1px)',
          backgroundSize: '24px 24px', maskImage: 'linear-gradient(90deg, transparent, #000 65%, transparent)',
        },
      }}
    >
      <Box sx={{ gridColumn: { xs: 2, md: 1 }, gridRow: 1, position: 'relative', display: 'grid', justifyItems: 'center' }}>
        {/* облачко с репликой Бита */}
        <Box
          role="status"
          aria-live="polite"
          sx={{
            position: 'absolute', bottom: 'calc(100% + 8px)', right: { xs: -4, md: 'auto' }, left: { md: -8 },
            width: 'max-content', maxWidth: { xs: 190, sm: 240, md: 260 },
            px: 1.25, py: 0.75, borderRadius: '12px', bgcolor: '#fcf2e5', color: '#2d1f15',
            fontSize: '.78rem', fontWeight: 600, lineHeight: 1.35, boxShadow: '0 8px 18px #1a100a66',
            opacity: line ? 1 : 0, transform: line ? 'none' : 'translateY(4px)', transition: 'opacity .25s, transform .25s', pointerEvents: 'none',
            '&::after': { content: '""', position: 'absolute', top: '100%', right: { xs: 28, md: 'auto' }, left: { md: 40 }, border: '6px solid transparent', borderTopColor: '#fcf2e5' },
          }}
        >
          {line}
        </Box>
        <Box
          component="button"
          type="button"
          aria-label="Потыкать Бита"
          onClick={() => react(pickLine('cta:poke', POKE_LINES), 'poke', 'hop')}
          sx={{
            all: 'unset', cursor: 'pointer', borderRadius: '16px', display: 'grid', placeItems: 'center',
            filter: 'drop-shadow(0 8px 10px #1a100abb)',
            '&:focus-visible': { outline: '2px solid #fde2c7', outlineOffset: 4 },
          }}
        >
          <BitAvatar height={{ xs: 62, sm: 88, md: 112 }} />
        </Box>
      </Box>
      <Box sx={{ gridColumn: { xs: 1, md: 2 }, gridRow: 1, minWidth: 0 }}>
        <Typography id="home-cta-heading" variant="h4" component="h2" sx={{ fontSize: { xs: '1.3rem', sm: '1.75rem', md: '2rem' } }}>
          Начните с одного вопроса
        </Typography>
        <Typography sx={{ mt: 0.75, maxWidth: '46ch', color: '#e4cfbb', fontSize: { xs: '0.875rem', sm: '1rem' } }}>
          {isAuthenticated
            ? 'Выберите тему, дайте короткий ответ и сверьтесь с разбором.'
            : 'Создайте аккаунт, чтобы открыть каталог и сохранять прогресс.'}
        </Typography>
      </Box>
      <Button
        component={RouterLink}
        to={isAuthenticated ? '/questions' : '/register'}
        variant="contained"
        size="large"
        endIcon={<ArrowForwardIcon sx={{ fontSize: 18 }} />}
        onPointerEnter={cheer}
        onFocus={cheer}
        sx={{
          gridColumn: { xs: '1 / -1', md: 3 }, justifySelf: { xs: 'start', md: 'end' },
          color: '#2d1f15', bgcolor: '#f1ba89', border: '1px solid #f9c59a',
          '&:hover': { bgcolor: '#f8cda7', borderColor: '#f8cda7' },
          '&.Mui-focusVisible': { outline: '2px solid #fde2c7', outlineOffset: 3 },
        }}
      >
        {isAuthenticated ? 'К вопросам' : 'Начать бесплатно'}
      </Button>
    </Box>
  );
};
