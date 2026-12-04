import type { SvgIconComponent } from '@mui/icons-material';
import { AutoAwesomeOutlined, FitnessCenterOutlined, HistoryEduOutlined, NewReleasesOutlined, SortByAlphaOutlined, WhatshotOutlined } from '@mui/icons-material';
import type { Palette } from '../../theme/tokens';
import type { BitTone } from '../../components/ui/bitVoice';

export interface ListMode {
  title: string;
  hint: string;
  Icon: SvgIconComponent;
  tone: BitTone;
  color: (c: Palette) => string;
}

/** Режим списка по сортировке: свой цвет, иконка и настроение реплики Бита. */
export const LIST_MODES: Record<string, ListMode> = {
  'updated_at:desc': { title: 'Свежие правки', hint: 'Сверху — недавно обновлённые', Icon: AutoAwesomeOutlined, tone: 'calm', color: (c) => c.accent },
  'created_at:desc': { title: 'Новинки', hint: 'Сверху — новые вопросы', Icon: NewReleasesOutlined, tone: 'cheer', color: (c) => c.info },
  'created_at:asc': { title: 'Классика', hint: 'Проверенные временем вопросы', Icon: HistoryEduOutlined, tone: 'calm', color: (c) => c.accent },
  'difficulty:asc': { title: 'Разминка', hint: 'От простого к сложному', Icon: FitnessCenterOutlined, tone: 'cheer', color: (c) => c.success },
  'difficulty:desc': { title: 'Хардкор', hint: 'Сначала самое сложное', Icon: WhatshotOutlined, tone: 'fire', color: (c) => c.danger },
  'title:asc': { title: 'Словарь', hint: 'По алфавиту, А→Я', Icon: SortByAlphaOutlined, tone: 'focus', color: (c) => c.info },
  'title:desc': { title: 'Словарь', hint: 'По алфавиту, Я→А', Icon: SortByAlphaOutlined, tone: 'focus', color: (c) => c.info },
};

export const listModeOf = (sort: string, dir: string): ListMode => LIST_MODES[`${sort}:${dir}`] ?? LIST_MODES['updated_at:desc'];
