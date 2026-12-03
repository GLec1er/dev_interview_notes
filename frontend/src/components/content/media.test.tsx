import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ThemeProvider as MuiThemeProvider } from '@mui/material';
import { lightTheme } from '../../theme/muiTheme';
import { ContentRenderer } from '../ContentRenderer';
import { API_BASE_URL } from '../../services/api';
import { resolveMediaUrl } from './mediaUrl';
import type { ContentBlock } from '../../types';

const render_ = vi.fn();
vi.mock('mermaid', () => ({
  default: {
    initialize: vi.fn(),
    render: (...args: unknown[]) => render_(...args),
  },
}));

const renderBlocks = (blocks: ContentBlock[]) =>
  render(
    <MuiThemeProvider theme={lightTheme}>
      <ContentRenderer blocks={blocks} />
    </MuiThemeProvider>,
  );

describe('resolveMediaUrl', () => {
  it('resolves content images against the API and keeps absolute urls', () => {
    expect(resolveMediaUrl('media/python/a.svg')).toBe(`${API_BASE_URL}/media/python/a.svg`);
    expect(resolveMediaUrl('https://example.com/a.png')).toBe('https://example.com/a.png');
    expect(resolveMediaUrl('/static/a.png')).toBe('/static/a.png');
    expect(resolveMediaUrl(undefined)).toBeUndefined();
  });
});

describe('image and diagram blocks', () => {
  it('renders an image with alt and caption and opens it full size on click', () => {
    renderBlocks([{ type: 'image', data: { url: 'media/python/a.svg', alt: 'Имена и объекты', caption: 'Подпись к схеме' } }]);
    const img = screen.getByAltText('Имена и объекты');
    expect(img).toHaveAttribute('src', `${API_BASE_URL}/media/python/a.svg`);
    expect(screen.getByText('Подпись к схеме')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Имена и объекты: открыть крупно/ }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getAllByAltText('Имена и объекты')).toHaveLength(2);
  });

  it('shows a placeholder instead of a broken image', () => {
    renderBlocks([{ type: 'image', data: { url: 'media/missing.png', alt: 'Схема' } }]);
    fireEvent.error(screen.getByAltText('Схема'));
    expect(screen.getByText(/Не удалось загрузить картинку: Схема/)).toBeInTheDocument();
  });

  it('renders a mermaid diagram as svg', async () => {
    render_.mockResolvedValueOnce({ svg: '<svg data-testid="diagram-svg"><text>A</text></svg>' });
    renderBlocks([{ type: 'diagram', data: { code: 'flowchart LR\n  A --> B', caption: 'Поток' } }]);
    expect(await screen.findByTestId('diagram-svg', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(render_).toHaveBeenCalledWith(expect.stringMatching(/^mermaid-/), 'flowchart LR\n  A --> B');
    expect(screen.getByRole('img', { name: 'Поток' })).toBeInTheDocument();
  });

  it('keeps a wide diagram readable: scrolls instead of shrinking below 70%', async () => {
    render_.mockResolvedValueOnce({ svg: '<svg data-testid="wide-svg" viewBox="0 0 1000 120"><text>A</text></svg>' });
    renderBlocks([{ type: 'diagram', data: { code: 'flowchart LR\n  A --> B --> C --> D' } }]);
    const svg = await screen.findByTestId('wide-svg', {}, { timeout: 5000 });
    expect(getComputedStyle(svg).minWidth).toBe('700px');
    expect(getComputedStyle(screen.getByRole('img', { name: 'Схема' })).overflowX).toBe('auto');
  });

  it('does not stretch a narrow diagram beyond its natural width', async () => {
    render_.mockResolvedValueOnce({ svg: '<svg data-testid="narrow-svg" viewBox="0 0 168 615"><text>A</text></svg>' });
    renderBlocks([{ type: 'diagram', data: { code: 'flowchart TB\n  A --> B --> C' } }]);
    const svg = await screen.findByTestId('narrow-svg', {}, { timeout: 5000 });
    expect(getComputedStyle(svg).maxWidth).toMatch(/min\(100%, 168px\)/);
  });

  it('falls back to the diagram source when mermaid cannot parse it', async () => {
    render_.mockRejectedValueOnce(new Error('Parse error'));
    renderBlocks([{ type: 'diagram', data: { code: 'flowchart ??' } }]);
    expect(await screen.findByText(/Не удалось нарисовать схему/, {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByText('flowchart ??')).toBeInTheDocument();
  });
});
