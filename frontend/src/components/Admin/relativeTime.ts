/** «5 мин назад» — отдельный модуль: нужен таблице пользователей без остальных подписей. */
export const relativeTime = (iso: string | null | undefined, now = Date.now()): string => {
  if (!iso) return 'никогда';
  const diff = Math.max(0, now - new Date(iso).getTime());
  const min = Math.floor(diff / 60_000);
  if (min < 1) return 'только что';
  if (min < 60) return `${min} мин назад`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} ч назад`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d} дн назад`;
  return new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' });
};
