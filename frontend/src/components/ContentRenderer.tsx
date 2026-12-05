import React, { Suspense, lazy } from 'react';
import { Box, Typography, alpha } from '@mui/material';
import {
  InfoOutlined as InfoIcon,
  LinkRounded as AnchorIcon,
  NorthEast as ExternalIcon,
  WarningAmberOutlined as WarningIcon,
} from '@mui/icons-material';
import { CodeBlock } from './CodeBlock';
import { ContentImage } from './content/MediaFigure';
import { resolveMediaUrl } from './content/mediaUrl';
import { FormattedText } from './FormattedText';
import { SOURCES_HEADING, blockText, describeUrl, headingId, parseSources, plainText } from './contentOutline';
import { fonts, layout, radius, useTokens } from '../theme/tokens';
import type { ContentBlock, ProgrammingLanguage } from '../types';

interface ContentRendererProps {
  blocks: ContentBlock[];
  /** Префикс id заголовков: по ним строится оглавление и ссылки на разделы. */
  anchorPrefix?: string;
  /** Подпись для первого абзаца перед первым заголовком (краткий ответ), например «Коротко». */
  leadLabel?: string;
}

// Mermaid (~1 МБ) грузится отдельным чанком и только на страницах, где есть схема
const MermaidDiagram = lazy(() => import('./content/MermaidDiagram'));

/** Отступ при прокрутке к якорю: липкая шапка не должна закрывать заголовок. */
const SCROLL_MARGIN = layout.headerHeight + 24;

const SourcesList = ({ text }: { text: string }) => {
  const { c } = useTokens();
  const links = parseSources(text);
  if (!links) return <FormattedText text={text} variant="body1" component="div" sx={{ mb: 2, color: c.text }} />;
  return (
    // minmax(0, 1fr): иначе элемент сетки не уже своего содержимого и длинный URL раздвигает колонку на телефоне
    <Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0, mb: 2, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 1 }}>
      {links.map(({ label, url }) => {
        const { host, path } = describeUrl(url);
        return (
          <li key={url}>
            <Box
              component="a"
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              sx={{
                display: 'flex', alignItems: 'center', gap: 1.5, minWidth: 0, px: 1.75, py: 1.25,
                border: `1px solid ${c.border}`, borderRadius: `${radius.md}px`, bgcolor: c.surface,
                color: c.text, textDecoration: 'none', transition: 'border-color 150ms ease, background-color 150ms ease',
                '&:hover': { borderColor: c.accentBorder, bgcolor: c.surfaceHover },
                '&:focus-visible': { outline: `2px solid ${c.accent}`, outlineOffset: 2 },
              }}
            >
              <Box sx={{ minWidth: 0, flex: 1 }}>
                <Box sx={{ fontSize: '0.875rem', fontWeight: 600 }}>
                  {label ? `${label} · ` : ''}{host}
                </Box>
                {path && (
                  <Box sx={{ fontFamily: fonts.mono, fontSize: '0.75rem', color: c.textSubtle, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {path}
                  </Box>
                )}
              </Box>
              <ExternalIcon sx={{ fontSize: 16, color: c.textSubtle, flexShrink: 0 }} />
            </Box>
          </li>
        );
      })}
    </Box>
  );
};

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

/**
 * Задание-конструктор вне режима собеседования: в вопросе — блоки для сборки,
 * в эталонном ответе — правильный порядок с вложенностью.
 */
const ConstructorBlockView = ({ block }: { block: ContentBlock }) => {
  const { c } = useTokens();
  const solution = block.data?.solution;
  const schema = block.data?.schema;
  const pieces = block.data?.pieces;
  const tables = block.data?.tables;
  const rowSx = { fontFamily: fonts.mono, fontSize: '0.8125rem', lineHeight: 1.5, color: c.text, overflowWrap: 'anywhere' } as const;

  if (schema?.length) {
    return (
      <Box component="figure" sx={{ m: 0, mb: 2.5, p: 2, border: `1px solid ${c.border}`, borderRadius: `${radius.lg}px`, bgcolor: c.surface }}>
        <Typography variant="overline" component="figcaption" sx={{ display: 'block', color: c.textSubtle, lineHeight: 1.6, mb: 1 }}>
          Эталонная схема
        </Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))' }, gap: 1 }}>
          {schema.map((table) => (
            <Box key={table.name} sx={{ border: `1px solid ${c.border}`, borderRadius: `${radius.md}px`, overflow: 'hidden', minWidth: 0 }}>
              <Box sx={{ ...rowSx, fontWeight: 650, px: 1.25, py: 0.5, bgcolor: c.surface2, borderBottom: `1px solid ${c.border}` }}>{table.name}</Box>
              <Box component="ul" sx={{ m: 0, px: 1.25, py: 0.75, listStyle: 'none', display: 'grid', gap: 0.25 }}>
                {table.fields.map((f) => (
                  <Box component="li" key={f.name} sx={rowSx}>
                    {f.name}
                    {f.ref && (
                      <Box component="span" sx={{ color: c.accent }}>
                        {' '}→ {f.ref}
                      </Box>
                    )}
                  </Box>
                ))}
              </Box>
            </Box>
          ))}
        </Box>
      </Box>
    );
  }

  if (solution?.length) {
    return (
      <Box component="figure" sx={{ m: 0, mb: 2.5, p: 2, border: `1px solid ${c.border}`, borderRadius: `${radius.lg}px`, bgcolor: c.surface }}>
        <Typography variant="overline" component="figcaption" sx={{ display: 'block', color: c.textSubtle, lineHeight: 1.6, mb: 1 }}>
          Эталонная сборка
        </Typography>
        <Box component="ol" sx={{ m: 0, p: 0, listStyle: 'none', display: 'grid', gap: 0.5 }}>
          {solution.map((step, i) => (
            <Box component="li" key={step.id} sx={{ display: 'flex', gap: 1, pl: `${(step.indent ?? 0) * 24}px` }}>
              <Box component="span" sx={{ ...rowSx, color: c.textSubtle, minWidth: 18, fontVariantNumeric: 'tabular-nums' }}>
                {i + 1}
              </Box>
              <Box component="span" sx={{ ...rowSx, flex: 1, pl: 1, borderLeft: `2px solid ${step.indent ? c.accentBorder : c.border}` }}>
                {step.text}
              </Box>
            </Box>
          ))}
        </Box>
      </Box>
    );
  }
  if (!pieces?.length) return null;
  return (
    <Box sx={{ mb: 2.5, p: 2, border: `1px dashed ${c.borderStrong}`, borderRadius: `${radius.lg}px`, bgcolor: c.surface }}>
      {block.data?.prompt && (
        <Typography variant="body2" sx={{ fontWeight: 600, mb: 1 }}>
          {block.data.prompt}
        </Typography>
      )}
      {tables?.length ? (
        <>
          <Typography variant="body2" sx={{ mb: 0.75 }}>
            Таблицы:{' '}
            <Box component="span" sx={rowSx}>
              {tables.join(', ')}
            </Box>
          </Typography>
          <Typography variant="body2">
            Поля:{' '}
            <Box component="span" sx={rowSx}>
              {pieces.map((p) => p.text).join(', ')}
            </Box>
          </Typography>
        </>
      ) : (
        <Box component="ul" sx={{ m: 0, pl: 2.5, display: 'grid', gap: 0.5 }}>
          {pieces.map((p) => (
            <Box component="li" key={p.id} sx={rowSx}>
              {p.text}
            </Box>
          ))}
        </Box>
      )}
      {block.data?.text_prompt && (
        <Typography variant="body2" sx={{ mt: 1.25 }}>
          <Box component="span" sx={{ fontWeight: 600 }}>
            Словами:{' '}
          </Box>
          {block.data.text_prompt}
        </Typography>
      )}
      <Typography variant="caption" component="p" sx={{ mt: 1.25, mb: 0, color: c.textMuted }}>
        {tables?.length
          ? 'Разложить поля по таблицам можно в режиме собеседования: места полей и внешние ключи проверятся автоматически.'
          : 'Собрать решение из этих блоков можно в режиме собеседования: порядок и вложенность проверятся автоматически.'}
      </Typography>
    </Box>
  );
};

export const ContentRenderer: React.FC<ContentRendererProps> = ({ blocks, anchorPrefix, leadLabel }) => {
  const { c } = useTokens();

  if (!blocks || !Array.isArray(blocks) || blocks.length === 0) {
    return (
      <Typography variant="body2" color="text.secondary">
        Нет контента для отображения
      </Typography>
    );
  }

  // Краткий ответ: первый абзац, за которым дальше идут разделы с заголовками
  const hasLead = Boolean(leadLabel)
    && ['paragraph', 'text'].includes(blocks[0]?.type as string)
    && blocks.some((block) => block?.type === 'heading');

  return (
    <Box>
      {blocks.map((block, index) => {
        if (!block || typeof block !== 'object') {
          return null;
        }

        const data = extractData(block);
        const text: string = data.text || data.content || '';
        const prev = index > 0 ? blocks[index - 1] : undefined;

        // API отдаёт и устаревшие типы блоков (text, list, quote, delimiter), которых нет в ContentType.
        switch (block.type as string) {
          case 'heading': {
            const level = data.level || 1;
            const id = anchorPrefix ? headingId(anchorPrefix, index) : undefined;
            return (
              <Box
                key={index}
                id={id}
                component={level === 1 ? 'h2' : 'h3'}
                sx={{
                  display: 'flex', alignItems: 'center', gap: 1, scrollMarginTop: SCROLL_MARGIN,
                  mt: index === 0 ? 0 : { xs: 4, md: 5 }, mb: 1.5,
                  fontSize: { xs: '1.1875rem', md: '1.3125rem' }, fontWeight: 650, lineHeight: 1.3, letterSpacing: '-0.015em',
                  color: c.text,
                  '&:hover .heading-anchor, & .heading-anchor:focus-visible': { opacity: 1 },
                }}
              >
                <FormattedText text={text} variant="inherit" component="span" />
                {id && (
                  <Box
                    component="a"
                    href={`#${id}`}
                    className="heading-anchor"
                    aria-label={`Ссылка на раздел «${plainText(text)}»`}
                    sx={{
                      display: { xs: 'none', md: 'inline-flex' }, alignItems: 'center', flexShrink: 0,
                      color: c.textSubtle, opacity: 0, transition: 'opacity 150ms ease', '&:hover': { color: c.accent },
                    }}
                  >
                    <AnchorIcon sx={{ fontSize: 18 }} />
                  </Box>
                )}
              </Box>
            );
          }

          case 'paragraph':
          case 'text':
            if (prev?.type === 'heading' && plainText(blockText(prev)) === SOURCES_HEADING) {
              return <SourcesList key={index} text={text} />;
            }
            if (index === 0 && hasLead) {
              return (
                <Box
                  key={index}
                  sx={{
                    mb: { xs: 3, md: 4 }, px: { xs: 2, md: 2.5 }, py: { xs: 1.75, md: 2 },
                    borderRadius: `${radius.lg}px`, border: `1px solid ${c.accentBorder}`, bgcolor: alpha(c.accent, 0.05),
                  }}
                >
                  <Box sx={{ mb: 0.75, fontSize: '0.75rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: c.accent }}>
                    {leadLabel}
                  </Box>
                  <FormattedText text={text} variant="body1" component="div" sx={{ color: c.text, fontSize: '1rem', lineHeight: 1.7, fontWeight: 500 }} />
                </Box>
              );
            }
            return (
              <FormattedText
                key={index}
                text={text}
                variant="body1"
                component="div"
                sx={{ mb: 2, color: c.text, fontSize: { xs: '0.9375rem', md: '1rem' }, lineHeight: 1.75 }}
              />
            );

          case 'code':
            return (
              <Box key={index} sx={{ my: 2.5 }}>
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
            const Icon = isInfo ? InfoIcon : WarningIcon;
            return (
              <Box
                key={index}
                role="note"
                sx={{
                  display: 'flex',
                  gap: 1.5,
                  my: 2.5,
                  px: 2,
                  py: 1.75,
                  borderRadius: `${radius.lg}px`,
                  border: `1px solid ${isInfo ? c.infoSoft : c.warningSoft}`,
                  boxShadow: `inset 3px 0 0 ${color}`,
                  backgroundColor: isInfo ? c.infoSoft : c.warningSoft,
                }}
              >
                <Icon sx={{ fontSize: 19, color, flexShrink: 0, mt: '2px' }} />
                <Box sx={{ minWidth: 0, color: c.text }}>
                  <Box sx={{ mb: 0.25, fontSize: '0.75rem', fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase', color }}>
                    {isInfo ? 'На заметку' : 'Важно'}
                  </Box>
                  <FormattedText text={text} variant="body2" component="div" sx={{ fontSize: '0.9375rem', lineHeight: 1.7 }} />
                </Box>
              </Box>
            );
          }

          case 'image':
            return <ContentImage key={index} src={resolveMediaUrl(data.url)} alt={data.alt} caption={data.caption} />;

          case 'diagram': {
            const code = (data.code || data.text || '').trim();
            if (!code) return null;
            return (
              <Suspense
                key={index}
                fallback={<Box aria-busy sx={{ my: 3, height: 180, borderRadius: `${radius.lg}px`, border: `1px solid ${c.border}`, bgcolor: c.surface }} />}
              >
                <MermaidDiagram code={code} caption={data.caption} />
              </Suspense>
            );
          }

          case 'constructor':
            return <ConstructorBlockView key={index} block={block} />;

          case 'practice':
            // задачу с запуском кода рисует редактор (PracticePanel), а не текст условия
            return null;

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
