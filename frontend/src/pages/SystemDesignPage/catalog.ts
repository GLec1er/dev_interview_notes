import type { SdChapter } from './chapters';

/** Прогресс главы для каталога: открытый шаг и сколько шагов пройдено (число считает сама глава). */
export interface SdChapterProgress {
  step: number;
  done: number;
  /** Когда глава сохранялась на сервере; у гостя времени нет. */
  updatedAt?: string;
}

/** Шагов в каждой главе одинаково: требования, оценка, API, дизайн, углубление, итог. */
export const SD_STEPS = [
  'Требования',
  'Оценка нагрузки',
  'API и данные',
  'Дизайн на карте',
  'Углубление',
  'Итог',
];

export type SdSort = 'book' | 'name' | 'recent';
export type SdStatus = '' | 'started' | 'new' | 'done';

export interface SdFilters {
  q: string;
  track: string;
  tech: string;
  status: SdStatus;
  sort: SdSort;
}

export const EMPTY_FILTERS: SdFilters = { q: '', track: '', tech: '', status: '', sort: 'book' };

const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е').trim();

/** Совпадение с поиском: название, сокращение, описание и технологии. */
export const matchesQuery = (ch: SdChapter, q: string) => {
  const words = norm(q).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = norm([ch.title, ch.abbr, ch.about, ...ch.tech, `глава ${ch.n}`].join(' '));
  return words.every((w) => hay.includes(w));
};

export const statusOf = (p: SdChapterProgress | undefined): Exclude<SdStatus, ''> =>
  !p ? 'new' : p.done >= SD_STEPS.length ? 'done' : 'started';

export const filterChapters = (
  chapters: SdChapter[],
  f: SdFilters,
  progress: Map<string, SdChapterProgress>,
) => {
  const list = chapters.filter(
    (ch) =>
      (!f.track || ch.book === f.track) &&
      (!f.tech || ch.tech.includes(f.tech)) &&
      (!f.status ||
        (f.status === 'started'
          ? statusOf(progress.get(ch.dir)) !== 'new'
          : statusOf(progress.get(ch.dir)) === f.status)) &&
      matchesQuery(ch, f.q),
  );
  if (f.sort === 'name') return [...list].sort((a, b) => a.title.localeCompare(b.title, 'ru'));
  if (f.sort === 'recent') {
    // Сначала начатые (свежие сверху, у гостя — по порядку глав), потом остальные как в книге.
    const rank = (ch: SdChapter) => (progress.has(ch.dir) ? 0 : 1);
    const at = (ch: SdChapter) => progress.get(ch.dir)?.updatedAt ?? '';
    return [...list].sort((a, b) => rank(a) - rank(b) || at(b).localeCompare(at(a)) || a.n - b.n);
  }
  return list;
};

/** Технологии с числом глав, частые первыми. */
export const techCounts = (chapters: SdChapter[]) => {
  const count = new Map<string, number>();
  chapters.forEach((ch) => ch.tech.forEach((t) => count.set(t, (count.get(t) ?? 0) + 1)));
  return [...count.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([tech, n]) => ({ tech, n }));
};

/** Глава для кнопки «Продолжить»: последняя сохранённая, у гостя — первая начатая и не пройденная. */
export const continueChapter = (
  chapters: SdChapter[],
  progress: Map<string, SdChapterProgress>,
) => {
  const open = chapters.filter((ch) => statusOf(progress.get(ch.dir)) === 'started');
  return open.sort(
    (a, b) =>
      (progress.get(b.dir)?.updatedAt ?? '').localeCompare(progress.get(a.dir)?.updatedAt ?? '') ||
      a.n - b.n,
  )[0];
};

/** Фильтры живут в адресе страницы: ссылкой можно поделиться, «назад» из главы возвращает к тому же списку. */
export const filtersFromParams = (p: URLSearchParams): SdFilters => {
  const sort = p.get('sort');
  const status = p.get('status');
  return {
    q: p.get('q') ?? '',
    track: p.get('track') ?? '',
    tech: p.get('tech') ?? '',
    status: status === 'started' || status === 'new' || status === 'done' ? status : '',
    sort: sort === 'name' || sort === 'recent' ? sort : 'book',
  };
};

export const filtersToParams = (f: SdFilters) => {
  const p = new URLSearchParams();
  if (f.q) p.set('q', f.q);
  if (f.track) p.set('track', f.track);
  if (f.tech) p.set('tech', f.tech);
  if (f.status) p.set('status', f.status);
  if (f.sort !== 'book') p.set('sort', f.sort);
  return p;
};
