/**
 * «Экран» продукта на главной: тёплая тёмная палитра, общая для превью в обеих темах
 * (как у интерактивного примера Python в hero). Так превью читаются как кусочки интерфейса,
 * а не как ещё одна карточка.
 */
export const screen = {
  bg: '#1b1916',
  panel: '#26231e',
  raised: '#302a22',
  border: '#453b30',
  borderStrong: '#645140',
  text: '#fcf5e8',
  muted: '#d0bcaa',
  subtle: '#a8937f',
  accent: '#f1ba89',
  accentSoft: '#553b2b',
  green: '#a8eacb',
  amber: '#f0ce99',
  red: '#f4a08f',
} as const;

export const screenFrameSx = {
  minWidth: 0,
  borderRadius: '14px',
  border: `1px solid ${screen.border}`,
  bgcolor: screen.bg,
  color: screen.text,
  boxShadow: '0 1px 0 #3e352c inset, 0 10px 24px #1a100a38',
} as const;
