import type { ContentBlock } from '../../types';

export type Severity = 'success' | 'error';
export type Notify = (message: string, severity?: Severity) => void;

export const formatDate = (value?: string | null): string | null => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
};

// Старые записи хранят код блока в data.content, а редактор ожидает data.code.
export const normalizeCodeBlocks = (blocks: ContentBlock[] | undefined): ContentBlock[] =>
  (blocks || []).map((block) => {
    if (block.type !== 'code' || !block.data) return block;
    const data = block.data as ContentBlock['data'] & { content?: string };
    if (data.content !== undefined && data.code === undefined) {
      return { ...block, data: { ...data, code: data.content, content: undefined } };
    }
    return block;
  });

export const getErrorDetail = (err: unknown, fallback: string): string => {
  const detail = (err as { response?: { data?: { detail?: unknown } } } | null)?.response?.data?.detail;
  return typeof detail === 'string' ? detail : fallback;
};

export const slugify = (title: string): string =>
  title
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .trim();
