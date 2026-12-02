import { useState } from 'react';
import { Box } from '@mui/material';
import { radius, useTokens } from '../../theme/tokens';
import type { Company } from '../../types';

const bundledLogos = import.meta.glob<string>('../../assets/company-logos/*.png', {
  eager: true,
  import: 'default',
  query: '?url&no-inline',
});

interface CompanyLogoProps {
  company: Pick<Company, 'slug' | 'name' | 'logo_url'>;
  size?: number;
}

export const CompanyLogo = ({ company, size = 44 }: CompanyLogoProps) => {
  const { c } = useTokens();
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const bundledUrl = bundledLogos[`../../assets/company-logos/${company.slug}.png`];
  const logoUrl = company.logo_url && company.logo_url !== failedUrl ? company.logo_url : bundledUrl;
  const [failedBundledUrl, setFailedBundledUrl] = useState<string | null>(null);
  const showImage = Boolean(logoUrl) && logoUrl !== failedBundledUrl;
  const inner = Math.round(size * 0.72);
  const initials = company.name.trim().split(/[\s-]+/u).slice(0, 2).map((part) => part.charAt(0)).join('').toUpperCase();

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
      {showImage && logoUrl ? (
        <Box
          component="img" loading="lazy" decoding="async"
          src={logoUrl}
          alt=""
          width={inner}
          height={inner}
          onError={() => {
            if (logoUrl === bundledUrl) setFailedBundledUrl(logoUrl);
            else setFailedUrl(logoUrl);
          }}
          sx={{ width: inner, height: inner, objectFit: 'contain', display: 'block' }}
        />
      ) : (
        <Box component="span" aria-hidden sx={{ fontSize: Math.round(size * 0.34), fontWeight: 700 }}>
          {initials}
        </Box>
      )}
    </Box>
  );
};
