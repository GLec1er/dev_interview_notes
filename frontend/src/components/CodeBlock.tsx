import React, { useState } from 'react';
import { Box, Button, useMediaQuery, useTheme } from '@mui/material';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { oneDark, oneLight } from 'react-syntax-highlighter/dist/esm/styles/prism';
import { Check as CheckIcon, ContentCopy as CopyIcon } from '@mui/icons-material';
import { fonts, radius, useTokens } from '../theme/tokens';
import type { ProgrammingLanguage } from '../types';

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
        <SyntaxHighlighter
          language={language}
          style={mode === 'dark' ? oneDark : oneLight}
          customStyle={{
            margin: 0,
            padding: isMobile ? '12px 14px' : '14px 16px',
            background: 'transparent',
            fontSize,
            fontFamily: fonts.mono,
            lineHeight: 1.6,
          }}
          codeTagProps={{ style: { fontFamily: fonts.mono, background: 'transparent' } }}
          showLineNumbers={!isMobile}
          lineNumberStyle={{
            minWidth: '2.25em',
            paddingRight: '1em',
            color: c.textSubtle,
            fontFamily: fonts.mono,
            fontSize,
          }}
        >
          {code}
        </SyntaxHighlighter>
      </Box>
    </Box>
  );
};
