/** Вкладки профиля. Активная хранится в адресе: `/profile?tab=progress`, — ссылкой можно поделиться. */
export const PROFILE_TABS = ['activity', 'progress', 'achievements', 'account'] as const;
export type ProfileTab = (typeof PROFILE_TABS)[number];

export const DEFAULT_TAB: ProfileTab = 'activity';

export const TAB_LABELS: Record<ProfileTab, string> = {
  activity: 'Активность',
  progress: 'Прогресс',
  achievements: 'Достижения',
  account: 'Аккаунт',
};

const isTab = (v: string | null | undefined): v is ProfileTab => PROFILE_TABS.includes(v as ProfileTab);

/**
 * Вкладка из адреса. Старые ссылки `/profile#achievements` (до вкладок витрина была якорем)
 * открывают «Достижения»; неизвестное значение — вкладку по умолчанию.
 */
export const tabFromLocation = (search: string, hash: string): ProfileTab => {
  const fromQuery = new URLSearchParams(search).get('tab');
  if (isTab(fromQuery)) return fromQuery;
  const fromHash = hash.replace(/^#/, '');
  return isTab(fromHash) ? fromHash : DEFAULT_TAB;
};

/** Адрес вкладки: у вкладки по умолчанию параметра нет, чтобы `/profile` оставался чистым. */
export const tabHref = (tab: ProfileTab) => (tab === DEFAULT_TAB ? '/profile' : `/profile?tab=${tab}`);
