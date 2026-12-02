import React from 'react';
import { Box, Typography } from '@mui/material';
import {
  InfoOutlined as InfoIcon,
  WarningAmberOutlined as WarningIcon,
} from '@mui/icons-material';
import { CodeBlock } from './CodeBlock';
import { FormattedText } from './FormattedText';
import { radius, useTokens } from '../theme/tokens';
import type { ContentBlock, ProgrammingLanguage } from '../types';

interface ContentRendererProps {
  blocks: ContentBlock[];
}

// Редактор и старые записи используют разные поля, поэтому описываем их все как необязательные.
interface BlockData {
  text?: string;
  content?: string;
  code?: string;
  language?: ProgrammingLanguage;
  level?: number;
  url?: string;
  alt?: string;
  caption?: string;
  items?: string[];
  style?: string;
  data?: unknown;
}

const extractData = (block: ContentBlock): BlockData => {
  const raw = (block.data ?? {}) as BlockData;
  // Часть блоков приходит от API с лишней вложенностью data.data
  if (raw.data && typeof raw.data === 'object') {
    return raw.data as BlockData;
  }
  return raw;
};

export const ContentRenderer: React.FC<ContentRendererProps> = ({ blocks }) => {
  const { c } = useTokens();

  if (!blocks || !Array.isArray(blocks) || blocks.length === 0) {
    return (
      <Typography variant="body2" color="text.secondary">
        Нет контента для отображения
      </Typography>
    );
  }

  return (
    <Box>
      {blocks.map((block, index) => {
        if (!block || typeof block !== 'object') {
          return null;
        }

        const data = extractData(block);
        const text: string = data.text || data.content || '';

        // API отдаёт и устаревшие типы блоков (text, list, quote, delimiter), которых нет в ContentType.
        switch (block.type as string) {
          case 'heading': {
            const level = data.level || 1;
            return (
              <FormattedText
                key={index}
                text={text}
                variant={level === 1 ? 'h5' : 'h6'}
                component="div"
                sx={{ mt: level === 1 ? 3.5 : 2.5, mb: 1.5, color: c.text }}
              />
            );
          }

          case 'paragraph':
          case 'text':
            return (
              <FormattedText
                key={index}
                text={text}
                variant="body1"
                component="div"
                sx={{ mb: 2, color: c.text, lineHeight: 1.75 }}
              />
            );

          case 'code':
            return (
              <Box key={index} sx={{ mb: 2.5 }}>
                <CodeBlock
                  code={data.code || data.text || ''}
                  language={data.language || 'text'}
                />
              </Box>
            );

          case 'info':
          case 'warning': {
            const isInfo = block.type === 'info';
            const color = isInfo ? c.info : c.warning;
            return (
              <Box
                key={index}
                sx={{
                  display: 'flex',
                  gap: 1.5,
                  mb: 2.5,
                  px: 2,
                  py: 1.5,
                  borderRadius: `${radius.md}px`,
                  borderLeft: `2px solid ${color}`,
                  backgroundColor: isInfo ? c.infoSoft : c.warningSoft,
                }}
              >
                {isInfo ? (
                  <InfoIcon sx={{ fontSize: 18, color, flexShrink: 0, mt: '1px' }} />
                ) : (
                  <WarningIcon sx={{ fontSize: 18, color, flexShrink: 0, mt: '1px' }} />
                )}
                <Box sx={{ minWidth: 0, fontSize: '0.875rem', lineHeight: 1.65, color: c.text }}>
                  <FormattedText text={text} variant="body2" component="div" />
                </Box>
              </Box>
            );
          }

          case 'image':
            return (
              <Box key={index} sx={{ mb: 2.5 }}>
                <Box
                  component="img" loading="lazy" decoding="async"
                  src={data.url}
                  alt={data.alt || 'Изображение'}
                  sx={{
                    display: 'block',
                    maxWidth: '100%',
                    height: 'auto',
                    borderRadius: `${radius.lg}px`,
                    border: `1px solid ${c.border}`,
                  }}
                  onError={(e: React.SyntheticEvent<HTMLImageElement>) => {
                    e.currentTarget.style.display = 'none';
                  }}
                />
                {data.caption && (
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
                    {data.caption}
                  </Typography>
                )}
              </Box>
            );

          case 'list': {
            const items: string[] = data.items || [];
            const ListComponent = data.style === 'ordered' ? 'ol' : 'ul';
            return (
              <Box
                key={index}
                component={ListComponent}
                sx={{
                  mb: 2,
                  pl: 2.5,
                  '& li': {
                    mb: 0.75,
                    lineHeight: 1.7,
                    fontSize: '0.9375rem',
                    color: c.text,
                    '&::marker': { color: c.textMuted },
                  },
                }}
              >
                {items.map((item: string, itemIndex: number) => (
                  <Typography key={itemIndex} component="li" variant="body1">
                    <FormattedText text={item} variant="body1" />
                  </Typography>
                ))}
              </Box>
            );
          }

          case 'quote':
            return (
              <Box
                key={index}
                sx={{ mb: 2.5, pl: 2, py: 0.25, borderLeft: `2px solid ${c.borderStrong}` }}
              >
                <FormattedText
                  text={text}
                  variant="body1"
                  component="div"
                  sx={{ color: c.textMuted, lineHeight: 1.75, fontStyle: 'italic' }}
                />
                {data.caption && (
                  <Typography variant="caption" sx={{ display: 'block', mt: 0.75, color: c.textSubtle }}>
                    — {data.caption}
                  </Typography>
                )}
              </Box>
            );

          case 'delimiter':
            return (
              <Box
                key={index}
                sx={{ my: 4, height: '1px', backgroundColor: c.border, width: '100%' }}
              />
            );

          default:
            console.warn(`Unknown block type: ${block.type}`, block);
            return null;
        }
      })}
    </Box>
  );
};
