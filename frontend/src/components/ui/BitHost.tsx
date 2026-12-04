import { useEffect, useState } from 'react';
import { Box, Typography } from '@mui/material';
import { radius, useTokens } from '../../theme/tokens';
import { BitAvatar } from './BitAvatar';
import { registerBitHost, useBitPose, useBitVoice } from './bitVoice';
import type { BitTone } from './bitVoice';

interface BitHostProps {
  /** Подпись над репликой: роль Бита на этой странице. */
  role: string;
  /** Что Бит говорит, пока ничего не сказал сам. */
  fallback: string;
}

/**
 * Бит-ведущий прямо на странице (например, интервьюер в собеседовании). Пока он на экране,
 * реплики Бита идут сюда, а облачко в шапке молчит. Аватар двигается синхронно с шапкой.
 */
export const BitHost = ({ role, fallback }: BitHostProps) => {
  const { c } = useTokens();
  const voice = useBitVoice();
  const { mood } = useBitPose();
  // сказанное до появления ведущего не повторяем
  const [seenId] = useState(() => voice?.id ?? 0);
  useEffect(() => registerBitHost(), []);

  const line = voice && voice.id > seenId ? voice : null;
  const toneColor: Record<BitTone, string> = { calm: c.accent, cheer: c.success, fire: c.danger, focus: c.warning };
  const color = line ? toneColor[line.tone] : c.accent;
  const status = mood === 'thinking' ? 'думает' : mood === 'listening' ? 'слушает' : mood === 'sleeping' ? 'задремал' : null;

  return (
    <Box
      sx={{
        display: 'flex', alignItems: 'center', gap: 1.5, px: { xs: 1.5, sm: 2 }, py: 1.25, mb: 2.5,
        border: `1px solid ${c.border}`, borderLeft: `3px solid ${color}`, borderRadius: `${radius.lg}px`,
        bgcolor: c.surface, transition: 'border-color .3s',
      }}
    >
      <BitAvatar height={{ xs: 44, sm: 52 }} />
      <Box sx={{ minWidth: 0 }}>
        <Typography component="div" sx={{ fontSize: '.72rem', fontWeight: 750, color, mb: 0.25, transition: 'color .3s' }}>
          {role}
          {status && <Box component="span" sx={{ fontWeight: 500, color: c.textMuted }}> · {status}…</Box>}
        </Typography>
        <Typography role="status" aria-live="polite" sx={{ fontSize: '.9rem', lineHeight: 1.45, color: c.text, overflowWrap: 'anywhere' }}>
          {line?.text ?? fallback}
        </Typography>
      </Box>
    </Box>
  );
};
