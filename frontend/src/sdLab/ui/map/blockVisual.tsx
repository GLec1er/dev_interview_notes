/** Значок блока: логотип технологии или эмодзи. */
import { logoOf } from './blockMeta';
import type { UiBlock } from '../labTypes';

export const BlockIcon = ({ b, size = 18 }: { b: UiBlock; size?: number }) => {
  const logo = logoOf(b);
  if (logo)
    return (
      <svg
        viewBox="0 0 24 24"
        width={size}
        height={size}
        fill={logo.color}
        role="img"
        aria-label={b.name}
        style={{ display: 'block' }}
      >
        <path d={logo.d} />
      </svg>
    );
  return (
    <span aria-hidden style={{ fontSize: size * 0.9, lineHeight: 1 }}>
      {b.icon || '▫️'}
    </span>
  );
};
