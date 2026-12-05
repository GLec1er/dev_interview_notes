import { useEffect, useState } from 'react';
import { Box, Skeleton } from '@mui/material';

interface Matrix {
  size: number;
  path: string;
}

/** Матрица QR → один SVG-path (по прямоугольнику на модуль): без innerHTML. */
const toPath = (size: number, data: ArrayLike<number>): string => {
  let d = '';
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (data[y * size + x]) d += `M${x} ${y}h1v1h-1z`;
    }
  }
  return d;
};

const QUIET = 2; // поля вокруг кода в модулях: сканеры читают надёжнее

/**
 * QR-код строки (otpauth:// для 2FA). Библиотека грузится лениво — только когда код
 * действительно показывают. Фон всегда белый: тёмная тема не должна мешать сканеру.
 */
export const QrCode = ({ value, size = 184, label }: { value: string; size?: number; label: string }) => {
  const [matrix, setMatrix] = useState<Matrix | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    import('qrcode')
      .then(({ create }) => {
        const qr = create(value, { errorCorrectionLevel: 'M' });
        if (!cancelled) setMatrix({ size: qr.modules.size, path: toPath(qr.modules.size, qr.modules.data) });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [value]);

  if (failed) return null; // секрет и ссылка всё равно показаны рядом
  if (!matrix) return <Skeleton variant="rounded" width={size} height={size} />;
  const box = matrix.size + QUIET * 2;
  return (
    <Box
      component="svg"
      role="img"
      aria-label={label}
      viewBox={`${-QUIET} ${-QUIET} ${box} ${box}`}
      shapeRendering="crispEdges"
      sx={{ width: size, height: size, display: 'block', backgroundColor: '#fff', borderRadius: 1, flexShrink: 0 }}
    >
      <path d={matrix.path} fill="#000" />
    </Box>
  );
};
