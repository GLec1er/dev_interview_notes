import { useEffect, useId, useState } from 'react';
import { Box } from '@mui/material';
import mermaid from 'mermaid';
import { fonts, palettes, radius, useTokens } from '../../theme/tokens';
import type { ThemeMode } from '../../theme/tokens';
import { CodeBlock } from '../CodeBlock';
import { MediaFigure } from './MediaFigure';

/** Цвета схем из палитры сайта: тёплые узлы, акцентные стрелки. */
const themeVariables = (mode: ThemeMode) => {
  const c = palettes[mode];
  return {
    darkMode: mode === 'dark',
    background: c.surface,
    fontFamily: fonts.sans,
    fontSize: '15px',
    primaryColor: mode === 'dark' ? '#2D2521' : '#F7F1E9',
    primaryBorderColor: mode === 'dark' ? '#6B5444' : '#D4C4B0',
    primaryTextColor: c.text,
    secondaryColor: c.surface2,
    tertiaryColor: c.surface,
    lineColor: c.accent,
    textColor: c.text,
    mainBkg: mode === 'dark' ? '#2D2521' : '#F7F1E9',
    nodeBorder: mode === 'dark' ? '#6B5444' : '#D4C4B0',
    clusterBkg: c.panel,
    clusterBorder: c.border,
    edgeLabelBackground: c.surface,
    actorBkg: mode === 'dark' ? '#2D2521' : '#F7F1E9',
    actorBorder: mode === 'dark' ? '#6B5444' : '#D4C4B0',
    noteBkgColor: c.warningSoft,
    noteBorderColor: c.warning,
  };
};

// Mermaid держит конфигурацию глобально: перед каждым рендером выставляем тему текущего режима.
const renderSvg = async (id: string, code: string, mode: ThemeMode) => {
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: 'base',
    themeVariables: themeVariables(mode),
    flowchart: { htmlLabels: true, curve: 'basis' },
  });
  const { svg } = await mermaid.render(id, code);
  return svg;
};

interface MermaidDiagramProps {
  code: string;
  caption?: string;
}

const MermaidDiagram = ({ code, caption }: MermaidDiagramProps) => {
  const { mode, c } = useTokens();
  const id = `mermaid-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const [result, setResult] = useState<{ key: string; svg?: string; error?: boolean } | null>(null);
  const key = `${mode}:${code}`;

  useEffect(() => {
    let cancelled = false;
    renderSvg(id, code, mode)
      .then((svg) => !cancelled && setResult({ key, svg }))
      .catch(() => !cancelled && setResult({ key, error: true }));
    return () => {
      cancelled = true;
    };
  }, [id, code, mode, key]);

  if (result?.key === key && result.error) {
    return (
      <Box sx={{ my: 3 }}>
        <Box sx={{ mb: 1, fontSize: '0.8125rem', color: c.textMuted }}>Не удалось нарисовать схему, исходный текст:</Box>
        <CodeBlock code={code} language="text" />
      </Box>
    );
  }

  const svg = result?.key === key ? result.svg : undefined;
  if (!svg) {
    return <Box aria-busy sx={{ my: 3, height: 180, borderRadius: `${radius.lg}px`, border: `1px solid ${c.border}`, bgcolor: c.surface }} />;
  }

  // SVG собран Mermaid в режиме securityLevel: 'strict' (подписи очищаются DOMPurify).
  const render = (big: boolean) => (
    <Box
      role="img"
      aria-label={caption || 'Схема'}
      sx={{ display: 'flex', justifyContent: 'center', '& svg': big ? { width: 'min(1200px, 90vw)', maxWidth: 'none !important', height: 'auto' } : { maxWidth: '100% !important', height: 'auto' } }}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );

  return (
    <MediaFigure caption={caption} label={caption ? `Схема: ${caption}` : 'Схема'} canvas="theme" zoomed={render(true)}>
      {render(false)}
    </MediaFigure>
  );
};

export default MermaidDiagram;
