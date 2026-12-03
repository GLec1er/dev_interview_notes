import type { Palette } from '../../../theme/tokens';

export type Kind = 'client' | 'edge' | 'backend' | 'data' | 'ops' | 'external';

export type Side = 'top' | 'bottom' | 'left' | 'right';

export type Access = 'public' | 'optional-user' | 'user' | 'admin' | 'guest-only';

export interface Endpoint {
  method: string;
  path: string;
  access: string;
  what?: string;
}

export interface ApiRouter {
  prefix: string;
  file: string;
  endpoints: Endpoint[];
}

export interface Column {
  name: string;
  type: string;
  pk?: boolean;
  fk?: string;
  nullable?: boolean;
  unique?: boolean;
  indexed?: boolean;
  note?: string;
}

export interface EdgeFacts {
  protocol: string;
  details: string[];
}

/** Раскрывающаяся секция в панели деталей. */
export type Section =
  | { kind: 'list'; title: string; items: string[]; open?: boolean }
  | { kind: 'steps'; title: string; items: string[]; open?: boolean }
  | {
      kind: 'table';
      title: string;
      head: string[];
      rows: string[][];
      mono?: number[];
      open?: boolean;
    }
  | { kind: 'endpoints'; title: string; caption?: string; endpoints: Endpoint[]; open?: boolean }
  | { kind: 'columns'; title: string; columns: Column[]; constraints?: string[]; open?: boolean };

export interface Details {
  title: string;
  kind: Kind;
  summary: string;
  points?: string[];
  files?: string[];
  notes?: string[];
  sections?: Section[];
}

export interface DiagramNode extends Details {
  id: string;
  subtitle: string;
  x: number;
  y: number;
  w?: number;
  h?: number;
  /** Короткая метка в углу блока: «16 полей», «55 эндпоинтов». */
  badge?: string;
}

export interface DiagramEdge {
  from: string;
  to: string;
  label?: string;
  dashed?: boolean;
  /** Сторона выхода/входа стрелки. По умолчанию выбирается автоматически. */
  fromSide?: Side;
  toSide?: Side;
  /** Промежуточные точки ломаной, если автоматический маршрут пересекает другие блоки. */
  via?: { x: number; y: number }[];
  /** Подробности связи: протокол и что по ней ходит. */
  facts?: EdgeFacts;
}

export interface Layer extends Details {
  id: string;
  modules: string[];
}

export interface FlowStep {
  title: string;
  text: string;
  /** Блок инфраструктурной схемы, на котором сейчас запрос. */
  node: string;
  /** Связь, по которой запрос пришёл в этот блок. */
  via?: string;
}

export const edgeKey = (e: Pick<DiagramEdge, 'from' | 'to'>) => `${e.from}>${e.to}`;

export const KIND_LABEL: Record<Kind, string> = {
  client: 'Клиент',
  edge: 'Edge / прокси',
  backend: 'Бэкенд',
  data: 'Данные',
  ops: 'Эксплуатация',
  external: 'Внешний сервис',
};

/**
 * success/warning светлой темы как цвет мелкого текста дают ≈3.2:1 на белом (меньше WCAG AA 4.5:1),
 * поэтому для текста берём на тон темнее. Для заливок и рамок остаются исходные цвета.
 */
const READABLE: Record<string, string> = { '#16A34A': '#15803D', '#D97706': '#B45309' };
export const readable = (color: string) => READABLE[color] ?? color;

export const kindColors = (c: Palette, kind: Kind): { fg: string; bg: string; text: string } => {
  const { fg, bg } = baseKindColors(c, kind);
  return { fg, bg, text: readable(fg) };
};

const baseKindColors = (c: Palette, kind: Kind): { fg: string; bg: string } => {
  switch (kind) {
    case 'client':
      return { fg: c.info, bg: c.infoSoft };
    case 'edge':
      return { fg: c.accent, bg: c.accentSoft };
    case 'backend':
      return { fg: c.success, bg: c.successSoft };
    case 'data':
      return { fg: c.warning, bg: c.warningSoft };
    case 'external':
      return { fg: c.danger, bg: c.dangerSoft };
    default:
      return { fg: c.textMuted, bg: c.surface2 };
  }
};

export const accessColors = (
  c: Palette,
  access: string,
): { fg: string; bg: string; label: string } => {
  switch (access) {
    case 'admin':
      return { fg: readable(c.danger), bg: c.dangerSoft, label: 'admin' };
    case 'user':
      return { fg: readable(c.info), bg: c.infoSoft, label: 'user' };
    case 'optional-user':
      return { fg: readable(c.success), bg: c.successSoft, label: 'user?' };
    case 'guest-only':
      return { fg: readable(c.warning), bg: c.warningSoft, label: 'guest' };
    default:
      return { fg: readable(c.textMuted), bg: c.surface2, label: 'public' };
  }
};
