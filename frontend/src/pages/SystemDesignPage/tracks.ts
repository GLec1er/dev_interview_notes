import type { SvgIconComponent } from '@mui/icons-material';
import {
  AutoAwesomeOutlined,
  EmojiObjectsOutlined,
  MenuBookOutlined,
  StreamOutlined,
} from '@mui/icons-material';
import type { Tokens } from '../../theme/tokens';

/** Направления каталога (книги в chapters.js): короткое имя, для чего идти и цвет. */
interface TrackMeta {
  short: string;
  about: string;
  icon: SvgIconComponent;
  tone: (c: Tokens['c'], dark: boolean) => string;
}

export const TRACKS: Record<string, TrackMeta> = {
  sdi2: {
    short: 'SDI Vol. 2',
    about: 'Системы из книги Алекса Сюя: цифры и схемы как в книге. Основа подготовки к SD-раунду.',
    icon: MenuBookOutlined,
    tone: (c) => c.accent,
  },
  de: {
    short: 'Data Engineering',
    about:
      'Конвейеры данных: ночной ETL в озеро, стриминг в OLAP, CDC и lakehouse. Для дата-инженеров.',
    icon: StreamOutlined,
    tone: (c) => c.info,
  },
  ai: {
    short: 'AI-системы',
    about:
      'Системы вокруг моделей: инференс LLM на GPU, рекомендательная лента, RAG по документам.',
    icon: AutoAwesomeOutlined,
    tone: (_c, dark) => (dark ? '#A78BFA' : '#7C3AED'),
  },
  cls: {
    short: 'Классика интервью',
    about:
      'Частые задачи, которых нет во втором томе: KV-хранилище, совместный редактор, мессенджер, такси.',
    icon: EmojiObjectsOutlined,
    tone: (c) => c.success,
  },
};
