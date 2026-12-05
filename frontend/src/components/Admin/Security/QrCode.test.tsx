import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { create } from 'qrcode';
import { QrCode } from './QrCode';

describe('QrCode', () => {
  it('draws every dark module of the otpauth URI as an SVG path', async () => {
    const uri = 'otpauth://totp/InterviewBox:a%40b.c?secret=JBSWY3DPEHPK3PXP&issuer=InterviewBox';
    render(<QrCode value={uri} label="QR для 2FA" />);
    const svg = await screen.findByRole('img', { name: 'QR для 2FA' });
    const path = svg.querySelector('path')!.getAttribute('d')!;
    const { modules } = create(uri, { errorCorrectionLevel: 'M' });
    const dark = Array.from(modules.data).filter(Boolean).length;
    await waitFor(() => expect(path.match(/M/g)?.length).toBe(dark));
    expect(svg.getAttribute('viewBox')).toBe(`-2 -2 ${modules.size + 4} ${modules.size + 4}`);
  });
});
