import React from 'react';
import Markdown from 'react-markdown';
import type { Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Box, Typography } from '@mui/material';
import type { SxProps, Theme } from '@mui/material/styles';
import { fonts, useTokens } from '../theme/tokens';
import { remarkSafeText } from '../lib/remarkSafeText';

interface FormattedTextProps {
  text: string;
  variant?: 'inherit' | 'body1' | 'body2' | 'caption' | 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
  component?: React.ElementType;
  sx?: SxProps<Theme>;
}

// Сырой HTML не рендерится (нет rehype-raw), набор элементов ограничен намеренно
const ALLOWED_ELEMENTS = [
  'p', 'strong', 'em', 'del', 'code', 'ul', 'ol', 'li', 'a', 'br',
  'table', 'thead', 'tbody', 'tr', 'th', 'td', 'input',
];
const REMARK_PLUGINS = [[remarkGfm, { singleTilde: false }], remarkSafeText] as React.ComponentProps<typeof Markdown>['remarkPlugins'];

export const FormattedText: React.FC<FormattedTextProps> = ({
  text,
  variant = 'body1',
  component = 'span',
  sx,
}) => {
  const { c } = useTokens();

  const components = React.useMemo<Components>(
    () => ({
      p: ({ children }) => <Box sx={{ mb: 1, '&:last-child': { mb: 0 } }}>{children}</Box>,
      code: ({ children }) => (
        <Box
          component="code"
          sx={{
            backgroundColor: c.surface2,
            borderRadius: '4px',
            padding: '1px 5px',
            fontFamily: fonts.mono,
            fontSize: '0.85em',
            color: c.text,
            border: `1px solid ${c.border}`,
            // длинный идентификатор (test_some_long_name) переносится, а не вылезает за колонку на телефоне
            overflowWrap: 'anywhere',
          }}
        >
          {children}
        </Box>
      ),
      ul: ({ children }) => (
        <Box component="ul" sx={{ listStyleType: 'disc', pl: 3, my: 1, color: c.text }}>
          {children}
        </Box>
      ),
      ol: ({ children }) => (
        <Box component="ol" sx={{ listStyleType: 'decimal', pl: 3, my: 1, color: c.text }}>
          {children}
        </Box>
      ),
      li: ({ children }) => (
        <Box component="li" sx={{ py: 0.25 }}>
          {children}
        </Box>
      ),
      a: ({ href, children }) => (
        <Box component="a" href={href} target="_blank" rel="noopener noreferrer" sx={{ color: c.accent }}>
          {children}
        </Box>
      ),
      table: ({ children }) => (
        <Box sx={{ overflowX: 'auto', my: 2, border: `1px solid ${c.border}`, borderRadius: '10px' }}>
          <Box
            component="table"
            sx={{
              width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem', lineHeight: 1.5,
              '& th, & td': { px: 1.5, py: 1, textAlign: 'left', verticalAlign: 'top', borderBottom: `1px solid ${c.border}` },
              '& th': { bgcolor: c.panelHead, fontWeight: 600, whiteSpace: 'nowrap', color: c.text },
              '& tbody tr:nth-of-type(even)': { bgcolor: c.panel },
              '& tbody tr:last-of-type td': { borderBottom: 0 },
              // в ячейке код не рвём посимвольно: широкая таблица прокручивается целиком
              '& code': { overflowWrap: 'normal' },
            }}
          >
            {children}
          </Box>
        </Box>
      ),
    }),
    [c],
  );

  if (!text) return null;

  return (
    <Typography variant={variant} component={component} sx={[{ overflowWrap: 'break-word' }, ...(Array.isArray(sx) ? sx : [sx])]}>
      <Markdown
        remarkPlugins={REMARK_PLUGINS}
        allowedElements={ALLOWED_ELEMENTS}
        unwrapDisallowed
        components={components}
      >
        {text}
      </Markdown>
    </Typography>
  );
};
