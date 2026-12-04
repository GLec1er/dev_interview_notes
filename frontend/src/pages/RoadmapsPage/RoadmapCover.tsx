import { Box } from '@mui/material';
import type { SxProps, Theme } from '@mui/material';
import pythonCover from '../../assets/roadmaps/python.webp';
import sqlCover from '../../assets/roadmaps/sql.webp';
import algorithmsCover from '../../assets/roadmaps/algorithms.webp';
import pythonLogo from '../../assets/roadmaps/python.png';
import { radius, useTokens } from '../../theme/tokens';

const COVERS: Record<string, string> = { python: pythonCover, sql: sqlCover, algorithms: algorithmsCover };
const GRADIENTS: Record<string, string> = {
  python: 'linear-gradient(120deg, #3f2a1e, #794829 58%, #d29a52)',
  sql: 'linear-gradient(120deg, #304a37, #51604b 58%, #a5b78c)',
  algorithms: 'linear-gradient(120deg, #332a25, #715543 58%, #c0845d)',
};

interface RoadmapCoverProps {
  slug: string;
  title: string;
  /** Логотип поверх обложки (у Python). */
  logo?: boolean;
  sx?: SxProps<Theme>;
}

/** Обложка роадмапа: картинка в тёплом тоне или градиент с буквой. */
export const RoadmapCover = ({ slug, title, logo = true, sx }: RoadmapCoverProps) => {
  const { c } = useTokens();
  const cover = COVERS[slug];
  return (
    <Box
      aria-hidden
      sx={[
        {
          position: 'relative',
          overflow: 'hidden',
          borderRadius: `${radius.md}px`,
          display: 'grid',
          placeItems: 'center',
          isolation: 'isolate',
          color: '#fff',
          background: GRADIENTS[slug] ?? `linear-gradient(120deg, ${c.inverse}, ${c.accent})`,
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      {cover ? (
        <Box
          component="img"
          loading="lazy"
          decoding="async"
          src={cover}
          alt=""
          sx={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            filter: slug === 'sql' ? 'grayscale(1) sepia(0.6) hue-rotate(58deg)' : 'grayscale(1) sepia(0.8)',
            zIndex: 0,
          }}
        />
      ) : (
        <Box sx={{ position: 'relative', zIndex: 1, fontSize: { xs: 28, sm: 34 }, opacity: 0.94 }}>
          {title.trim().charAt(0).toUpperCase() || '?'}
        </Box>
      )}
      {logo && slug === 'python' && (
        <Box
          component="img"
          loading="lazy"
          decoding="async"
          src={pythonLogo}
          alt=""
          width={76}
          height={88}
          sx={{ position: 'relative', zIndex: 1, width: 76, height: 88, objectFit: 'contain', filter: 'drop-shadow(0 3px 8px rgba(0,0,0,.4))' }}
        />
      )}
    </Box>
  );
};
