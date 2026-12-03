import React from 'react';
import { Box, Typography } from '@mui/material';
import { fonts, radius, useTokens } from '../../../theme/tokens';
import { CROSS_CUTTING, LAYERS } from './layers';
import { kindColors, type Layer } from './types';

const LayerCard: React.FC<{
  layer: Layer;
  selected: boolean;
  onSelect: () => void;
  big?: boolean;
}> = ({ layer, selected, onSelect, big }) => {
  const { c } = useTokens();
  const col = kindColors(c, layer.kind);
  const extra = layer.sections?.length ?? 0;
  return (
    <Box
      component="button"
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      sx={{
        all: 'unset',
        boxSizing: 'border-box',
        display: 'block',
        width: '100%',
        cursor: 'pointer',
        p: big ? 2.25 : 1.75,
        borderRadius: `${radius.lg}px`,
        border: `1px solid ${selected ? col.fg : c.border}`,
        boxShadow: selected ? `0 0 0 1px ${col.fg}` : 'none',
        backgroundColor: col.bg,
        transition: 'border-color .15s, transform .15s, box-shadow .15s',
        '&:hover': { borderColor: col.fg, transform: 'translateY(-1px)' },
        '&:focus-visible': { outline: `2px solid ${c.accent}`, outlineOffset: 2 },
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
        <Box sx={{ width: 10, height: 10, borderRadius: '3px', backgroundColor: col.fg }} />
        <Typography sx={{ fontWeight: 650, fontSize: big ? 17 : 15, color: c.text }}>
          {layer.title}
        </Typography>
        <Typography sx={{ ml: 'auto', fontSize: 12, color: col.text, fontFamily: fonts.mono }}>
          {extra > 0 ? `${extra} разделов ›` : '›'}
        </Typography>
      </Box>
      {big && (
        <Typography sx={{ fontSize: 13.5, color: c.textMuted, lineHeight: 1.5, mb: 1.25 }}>
          {layer.summary}
        </Typography>
      )}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.6 }}>
        {layer.modules.map((m) => (
          <Box
            key={m}
            component="span"
            sx={{
              fontFamily: fonts.mono,
              fontSize: 12,
              px: 0.9,
              py: 0.3,
              borderRadius: `${radius.xs}px`,
              backgroundColor: c.surface,
              border: `1px solid ${c.border}`,
              color: c.textMuted,
            }}
          >
            {m}
          </Box>
        ))}
      </Box>
    </Box>
  );
};

export const LayersView: React.FC<{ selected: string | null; onSelect: (id: string) => void }> = ({
  selected,
  onSelect,
}) => {
  const { c } = useTokens();
  const arrow = (
    <Box
      sx={{
        display: 'flex',
        justifyContent: 'center',
        color: c.textMuted,
        lineHeight: 1,
        py: 0.75,
        fontSize: 18,
      }}
    >
      ↓
    </Box>
  );
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 2fr) minmax(260px, 1fr)' },
        gap: 3,
        p: { xs: 0.5, sm: 1.5 },
      }}
    >
      <Box sx={{ display: 'flex', flexDirection: 'column' }}>
        <Typography
          variant="caption"
          sx={{ color: c.textMuted, fontFamily: fonts.mono, mb: 1, fontSize: 12 }}
        >
          HTTP-запрос ↓
        </Typography>
        {LAYERS.map((l, i) => (
          <React.Fragment key={l.id}>
            <LayerCard big layer={l} selected={selected === l.id} onSelect={() => onSelect(l.id)} />
            {i < LAYERS.length - 1 && arrow}
          </React.Fragment>
        ))}
        {arrow}
        <Box
          sx={{
            textAlign: 'center',
            p: 1.5,
            borderRadius: `${radius.lg}px`,
            border: `1px dashed ${c.borderStrong}`,
            fontFamily: fonts.mono,
            fontSize: 13,
            color: c.textMuted,
          }}
        >
          PostgreSQL
        </Box>
      </Box>
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        <Typography
          variant="caption"
          sx={{ color: c.textMuted, fontFamily: fonts.mono, fontSize: 12 }}
        >
          Сквозное
        </Typography>
        {CROSS_CUTTING.map((l) => (
          <LayerCard
            key={l.id}
            layer={l}
            selected={selected === l.id}
            onSelect={() => onSelect(l.id)}
          />
        ))}
      </Box>
    </Box>
  );
};
