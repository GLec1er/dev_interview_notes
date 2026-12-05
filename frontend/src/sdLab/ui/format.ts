/** Числа и единицы в интерфейсе лаборатории: разряды по-русски, дробь через запятую. */

/** «214 тыс.» в конце предложения давало «тыс..»: вторую точку убираем при выводе. */
export const tidy = (t: unknown) => String(t).replace(/(тыс|млн|млрд|мин|сек)\.\.(?!\.)/g, '$1.');

const fmt0 = (n: number) => {
  if (!Number.isFinite(n)) return '∞';
  const a = Math.abs(n);
  if (a >= 1e9) return (n / 1e9).toFixed(1).replace(/\.0$/, '') + ' млрд';
  if (a >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + ' млн';
  if (a >= 1e4) return (n / 1e3).toFixed(0) + ' тыс';
  if (a >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + ' тыс';
  if (a >= 100) return n.toFixed(0);
  if (a >= 10) return n.toFixed(1).replace(/\.0$/, '');
  // −0 и −0,001 это ноль, а не «-0 rps»
  return (n.toFixed(2).replace(/0+$/, '').replace(/\.$/, '') || '0').replace(/^-0$/, '0');
};

export const fmt = (n: number) => fmt0(n).replace('.', ',');
/** Задержка: биржа живёт в микросекундах, медленные потоки — в секундах. */
export const ms = (n: number) =>
  n >= 1000
    ? (n / 1000).toFixed(1).replace('.', ',') + ' с'
    : n > 0 && n < 1
      ? Math.round(n * 1000) + ' мкс'
      : Math.round(n) + ' мс';
export const money = (n: number) =>
  '$' + (n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : Math.round(n));
/** ×1800 читается легче, чем 180 000%. */
export const pct = (u: number) => (u < 10 ? Math.round(u * 100) + '%' : '×' + fmt(u));
export const dec1 = (n: number) => n.toFixed(1).replace('.', ',');

export type Level = 'bad' | 'warn' | 'ok';
/** Загрузка: до 70% спокойно, до 90% внимание, выше — перегрузка. */
export const level = (u: number): Level => (u > 0.9 ? 'bad' : u > 0.7 ? 'warn' : 'ok');

export const mmss = (t: number) => {
  const sec = Math.max(0, Math.round(t / 1000));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
};
