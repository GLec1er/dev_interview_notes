import { useState } from 'react';
import type { ReactNode } from 'react';
import { Box, ButtonBase, Dialog, IconButton, Tooltip } from '@mui/material';
import { Close as CloseIcon, ZoomOutMap as ZoomIcon } from '@mui/icons-material';
import { FormattedText } from '../FormattedText';
import { radius, useTokens } from '../../theme/tokens';

/** Светлая «подложка» для картинок и схем: схемы рисуют под белый фон, в тёмной теме они остаются читаемыми. */
export const MEDIA_CANVAS = '#FFFDFA';

interface MediaFigureProps {
  /** Содержимое в статье (картинка или SVG схемы). */
  children: ReactNode;
  /** Содержимое в полноэкранном просмотре; по умолчанию то же, что в статье. */
  zoomed?: ReactNode;
  caption?: string;
  /** Подпись кнопки увеличения для скринридера. */
  label: string;
  /** Схема рисуется на подложке темы (Mermaid сам подстраивает цвета), картинка — на светлой. */
  canvas?: 'light' | 'theme';
}

export const MediaFigure = ({ children, zoomed, caption, label, canvas = 'light' }: MediaFigureProps) => {
  const { c } = useTokens();
  const [open, setOpen] = useState(false);
  const bg = canvas === 'light' ? MEDIA_CANVAS : c.surface;

  return (
    <Box component="figure" sx={{ my: 3, mx: 0 }}>
      <ButtonBase
        onClick={() => setOpen(true)}
        aria-label={`${label}: открыть крупно`}
        sx={{
          position: 'relative', display: 'block', width: '100%', p: { xs: 1.5, md: 2.5 },
          bgcolor: bg, border: `1px solid ${c.border}`, borderRadius: `${radius.lg}px`, cursor: 'zoom-in',
          textAlign: 'center', overflow: 'hidden',
          '&:hover .zoom-hint, &:focus-visible .zoom-hint': { opacity: 1 },
          '&:focus-visible': { outline: `2px solid ${c.accent}`, outlineOffset: 2 },
        }}
      >
        {children}
        {/* На десктопе значок появляется поверх картинки при наведении; на телефоне наведения нет,
            поэтому подсказка стоит отдельной строкой под картинкой и не закрывает содержимое. */}
        <Box
          className="zoom-hint"
          aria-hidden
          sx={{
            position: { xs: 'static', md: 'absolute' }, top: 8, right: 8,
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0.5,
            width: { xs: 'fit-content', md: 30 }, height: { xs: 'auto', md: 30 }, mt: { xs: 1, md: 0 }, ml: 'auto',
            borderRadius: `${radius.sm}px`, fontSize: '0.75rem',
            bgcolor: { xs: 'transparent', md: 'rgba(9, 9, 11, 0.6)' }, color: { xs: c.textMuted, md: '#fff' },
            opacity: { xs: 1, md: 0 }, transition: 'opacity 150ms ease',
          }}
        >
          <ZoomIcon sx={{ fontSize: { xs: 14, md: 17 } }} />
          <Box component="span" sx={{ display: { md: 'none' } }}>Увеличить</Box>
        </Box>
      </ButtonBase>
      {caption && (
        <Box component="figcaption" sx={{ mt: 1, px: 0.5, color: c.textMuted, textAlign: 'center' }}>
          <FormattedText text={caption} variant="body2" component="div" sx={{ fontSize: '0.875rem', lineHeight: 1.55 }} />
        </Box>
      )}

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        maxWidth={false}
        aria-label={label}
        slotProps={{ paper: { sx: { m: { xs: 1, md: 3 }, maxWidth: 'calc(100vw - 16px)', bgcolor: c.surface, backgroundImage: 'none', borderRadius: `${radius.lg}px` } } }}
      >
        <Tooltip title="Закрыть">
          <IconButton
            aria-label="Закрыть"
            onClick={() => setOpen(false)}
            sx={{ position: 'absolute', top: 8, right: 8, zIndex: 1, bgcolor: 'rgba(9, 9, 11, 0.6)', color: '#fff', '&:hover': { bgcolor: 'rgba(9, 9, 11, 0.8)' } }}
          >
            <CloseIcon fontSize="small" />
          </IconButton>
        </Tooltip>
        <Box sx={{ p: { xs: 1.5, md: 2.5 }, overflow: 'auto', maxHeight: 'calc(100vh - 48px)' }}>
          <Box sx={{ p: { xs: 1.5, md: 3 }, bgcolor: bg, borderRadius: `${radius.md}px`, '& img, & svg': { maxWidth: '100%', height: 'auto' } }}>
            {zoomed ?? children}
          </Box>
          {caption && (
            <Box sx={{ mt: 1.5, color: c.textMuted, textAlign: 'center', maxWidth: 720, mx: 'auto' }}>
              <FormattedText text={caption} variant="body2" component="div" />
            </Box>
          )}
        </Box>
      </Dialog>
    </Box>
  );
};

interface ContentImageProps {
  src?: string;
  alt?: string;
  caption?: string;
}

export const ContentImage = ({ src, alt, caption }: ContentImageProps) => {
  const { c } = useTokens();
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <Box sx={{ my: 3, p: 2, border: `1px dashed ${c.borderStrong}`, borderRadius: `${radius.lg}px`, color: c.textMuted, fontSize: '0.875rem', textAlign: 'center' }}>
        Не удалось загрузить картинку{alt ? `: ${alt}` : ''}
      </Box>
    );
  }
  const isVector = /\.svg($|\?)/i.test(src);
  const img = (big: boolean) => (
    <Box
      component="img"
      src={src}
      alt={alt || ''}
      loading={big ? undefined : 'lazy'}
      decoding="async"
      onError={() => setFailed(true)}
      sx={{
        display: 'block', mx: 'auto', maxWidth: '100%', height: 'auto', maxHeight: big ? '80vh' : 560,
        // Векторную картинку в полноэкранном просмотре растягиваем, растровую показываем в натуральную величину
        ...(big && isVector ? { width: 'min(1200px, 90vw)' } : {}),
      }}
    />
  );
  return (
    <MediaFigure caption={caption} label={alt || 'Картинка'} zoomed={img(true)}>
      {img(false)}
    </MediaFigure>
  );
};
