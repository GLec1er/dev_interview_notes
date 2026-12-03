import type { ContentBlock } from '../types';

/** Заголовок раздела, который импорт добавляет в конец ответа со ссылками на источники. */
export const SOURCES_HEADING = 'Источники';

export interface OutlineItem {
  id: string;
  title: string;
}

interface TextData {
  text?: string;
  content?: string;
  data?: TextData;
}

export const blockText = (block: ContentBlock): string => {
  const raw = (block.data ?? {}) as TextData;
  const data = raw.data && typeof raw.data === 'object' ? raw.data : raw;
  return data.text || data.content || '';
};

/** Текст заголовка без markdown-разметки: для оглавления и якорей. */
export const plainText = (text: string): string => text.replace(/[`*~]/g, '').trim();

export const headingId = (prefix: string, index: number) => `${prefix}-${index}`;

/** Заголовки блоков в порядке появления; id совпадают с теми, что ставит ContentRenderer. */
export const collectOutline = (blocks: ContentBlock[] | undefined, prefix: string): OutlineItem[] =>
  (blocks ?? []).flatMap((block, index) =>
    block?.type === 'heading' ? [{ id: headingId(prefix, index), title: plainText(blockText(block)) }] : [],
  );

export interface SourceLink {
  label?: string;
  url: string;
}

/** Строки вида «- https://…» или «- Компания: https://…» из блока источников. */
export const parseSources = (text: string): SourceLink[] | null => {
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
  const links = lines.map((line) => {
    const match = /^-\s+(?:(.+?):\s+)?(https?:\/\/\S+)$/u.exec(line);
    return match ? { label: match[1], url: match[2] } : null;
  });
  return links.length > 0 && links.every(Boolean) ? (links as SourceLink[]) : null;
};

export const describeUrl = (url: string): { host: string; path: string } => {
  try {
    const parsed = new URL(url);
    const path = decodeURI(parsed.pathname + parsed.hash).replace(/\/$/, '');
    return { host: parsed.hostname.replace(/^www\./, ''), path };
  } catch {
    return { host: url, path: '' };
  }
};
