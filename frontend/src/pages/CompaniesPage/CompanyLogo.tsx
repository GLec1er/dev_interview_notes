import { useState } from 'react';
import { Box } from '@mui/material';
import { BusinessOutlined as BusinessIcon } from '@mui/icons-material';
import { radius, useTokens } from '../../theme/tokens';

interface CompanyLogoProps {
  logoUrl?: string | null;
  size?: number;
}

/** Логотип в белом квадрате: картинка вписывается целиком, при ошибке загрузки показывается иконка. */
export const CompanyLogo = ({ logoUrl, size = 44 }: CompanyLogoProps) => {
  const { c } = useTokens();
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showImage = Boolean(logoUrl) && failedUrl !== logoUrl;
  const inner = Math.round(size * 0.72);

  return (
    <Box
      component="span"
      sx={{
        width: size,
        height: size,
        flexShrink: 0,
        display: 'inline-grid',
        placeItems: 'center',
        verticalAlign: 'middle',
        borderRadius: `${size >= 40 ? radius.lg - 2 : radius.md}px`,
        backgroundColor: showImage ? '#fff' : c.surface2,
        border: `1px solid ${c.border}`,
        overflow: 'hidden',
        color: c.textSubtle,
      }}
    >
      {showImage ? (
        <Box
          component="img"
          src={logoUrl ?? undefined}
          alt=""
          onError={() => setFailedUrl(logoUrl ?? null)}
          sx={{ width: inner, height: inner, objectFit: 'contain', display: 'block' }}
        />
      ) : (
        <BusinessIcon sx={{ fontSize: Math.round(size * 0.5) }} />
      )}
    </Box>
  );
};
