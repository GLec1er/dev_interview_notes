import type { BadgeTier } from './achievements';

/** Цвет чернил паспорта: у каждого роадмапа свой, в духе его логотипа. */
const INKS: Record<string, { ink: string; accent: string }> = {
  python: { ink: '#2b5797', accent: '#e0a800' },
  sql: { ink: '#1f6f5c', accent: '#b8860b' },
  algorithms: { ink: '#a2421c', accent: '#2b5797' },
};

const hash = (text: string) => {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
};

export const roadmapInk = (slug: string) => {
  const known = INKS[slug];
  if (known) return known;
  const hue = hash(slug) % 360;
  return { ink: `hsl(${hue} 55% 32%)`, accent: `hsl(${(hue + 150) % 360} 60% 40%)` };
};

/** Чернила визы по рангу: бронзовая, серебряная (графит) и золотая. */
export const VISA_INK: Record<Exclude<BadgeTier, 'milestone'>, string> = {
  bronze: '#94552a',
  silver: '#4a5568',
  gold: '#9a6f0c',
};

export const VISA_SCOPE: Record<Exclude<BadgeTier, 'milestone'>, string> = {
  bronze: 'Лёгкие вопросы',
  silver: 'Лёгкие и средние',
  gold: 'Весь маршрут',
};

/** Штамп ставят от руки: небольшой наклон и сдвиг, стабильные для каждого штампа. */
export const stampTilt = (id: string) => {
  const h = hash(id);
  return { rotate: (h % 25) - 12, dx: ((h >> 5) % 9) - 4, dy: ((h >> 9) % 7) - 3 };
};

/** Строка машиночитаемой зоны внизу страницы паспорта. */
export const mrzLine = (slug: string, done: number, total: number) => {
  const head = `P<IBX${slug.toUpperCase().replace(/[^A-Z0-9]/g, '<')}<<STEPS<${done}<OF<${total}`;
  return head.padEnd(44, '<').slice(0, 44);
};

/** Бумага паспорта: кремовая с тонкой гильошной сеткой в цвет чернил. */
export const PAPER = '#f4eee0';
export const paperPattern = (ink: string) =>
  [
    `repeating-radial-gradient(circle at 0 0, transparent 0 11px, color-mix(in srgb, ${ink} 6%, transparent) 11px 12px)`,
    `repeating-radial-gradient(circle at 100% 100%, transparent 0 11px, color-mix(in srgb, ${ink} 5%, transparent) 11px 12px)`,
  ].join(', ');
