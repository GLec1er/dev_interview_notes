import React, { Suspense, lazy, useState } from 'react';
import { Box, Button, useMediaQuery, useTheme } from '@mui/material';
import { Check as CheckIcon, ContentCopy as CopyIcon } from '@mui/icons-material';
import { fonts, radius, useTokens } from '../theme/tokens';
import type { ProgrammingLanguage } from '../types';

// Подсветка (Prism + грамматики) грузится отдельным чанком; до этого показываем обычный <pre>
const HighlightedCode = lazy(() => import('./HighlightedCode'));

interface CodeBlockProps {
  code: string;
  language?: ProgrammingLanguage;
}

export const CodeBlock: React.FC<CodeBlockProps> = ({ code, language = 'text' }) => {
  const [copied, setCopied] = useState(false);
  const { mode, c } = useTokens();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy:', err);
    }
  };

  const fontSize = isMobile ? '13px' : '14px';
  const padding = isMobile ? '12px 14px' : '14px 16px';

  return (
    <Box
      sx={{
        overflow: 'hidden',
        borderRadius: `${radius.lg}px`,
        border: `1px solid ${c.border}`,
        backgroundColor: c.codeBg,
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          pl: 2,
          pr: 1,
          py: 0.5,
          borderBottom: `1px solid ${c.border}`,
        }}
      >
        <Box
          component="span"
          sx={{
            fontFamily: fonts.mono,
            fontSize: '0.6875rem',
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
            color: c.textMuted,
          }}
        >
          {language === 'text' || language === 'other' ? 'код' : language}
        </Box>
        <Button
          size="small"
          variant="text"
          onClick={handleCopy}
          startIcon={copied ? <CheckIcon sx={{ fontSize: 14 }} /> : <CopyIcon sx={{ fontSize: 14 }} />}
          sx={copied ? { color: c.success } : undefined}
        >
          {copied ? 'Скопировано' : 'Копировать'}
        </Button>
      </Box>
      <Box sx={{ overflowX: 'auto' }}>
        <Suspense
          fallback={
            <pre style={{ margin: 0, padding, fontSize, fontFamily: fonts.mono, lineHeight: 1.6 }}>
              <code>{code}</code>
            </pre>
          }
        >
          <HighlightedCode
            code={code}
            language={language}
            mode={mode}
            fontSize={fontSize}
            padding={padding}
            showLineNumbers={!isMobile && code.split('\n').length > 3}
            lineNumberColor={c.textSubtle}
          />
        </Suspense>
      </Box>
    </Box>
  );
};
