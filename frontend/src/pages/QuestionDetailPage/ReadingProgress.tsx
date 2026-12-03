import { useEffect, useRef } from 'react';
import { Box } from '@mui/material';
import { layout, useTokens } from '../../theme/tokens';

/** Тонкая полоса под шапкой: сколько страницы уже прочитано. Обновляется без перерисовки React. */
export const ReadingProgress = () => {
  const { c } = useTokens();
  const bar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const ratio = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      if (bar.current) bar.current.style.transform = `scaleX(${ratio})`;
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <Box
      aria-hidden
      sx={{ position: 'fixed', top: layout.headerHeight, left: 0, right: 0, height: 2, zIndex: (theme) => theme.zIndex.appBar, pointerEvents: 'none' }}
    >
      <Box ref={bar} sx={{ height: '100%', bgcolor: c.accent, transform: 'scaleX(0)', transformOrigin: '0 50%' }} />
    </Box>
  );
};
