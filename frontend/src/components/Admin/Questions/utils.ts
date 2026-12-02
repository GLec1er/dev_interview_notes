import type { ContentBlock } from '../../../types';
import type { Difficulty } from '../../../utils/difficulty';

export const ITEMS_PER_PAGE = 10;

export interface QuestionFormData {
  title: string;
  slug: string;
  difficulty: Difficulty;
  is_published: boolean;
  category_id: string;
  user_id: string;
  company_ids: string[];
}

export const EMPTY_QUESTION_FORM: QuestionFormData = {
  title: '',
  slug: '',
  difficulty: 'easy',
  is_published: false,
  category_id: '',
  user_id: '',
  company_ids: [],
};

type LegacyBlockData = NonNullable<ContentBlock['data']> & { content?: string };

/** Старые блоки кода хранят исходник в `content`, редактор ожидает `code`. */
export const normalizeCodeBlocks = (blocks: ContentBlock[]): ContentBlock[] =>
  blocks.map((block) => {
    if (block.type === 'code' && block.data) {
      const data = block.data as LegacyBlockData;
      if (data.content !== undefined && data.code === undefined) {
        const converted: LegacyBlockData = { ...data, code: data.content, content: undefined };
        return { ...block, data: converted };
      }
    }
    return block;
  });

export const getErrorDetail = (err: unknown, fallback: string): string => {
  const detail = (err as { response?: { data?: { detail?: unknown } } } | null)?.response?.data?.detail;
  return typeof detail === 'string' && detail ? detail : fallback;
};
