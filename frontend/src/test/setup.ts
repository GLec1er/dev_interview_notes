import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup, configure } from '@testing-library/react';

afterEach(() => cleanup());

// jsdom не реализует scrollTo (его вызывает ScrollRestoration); в node-окружении (PGlite) window нет
if (typeof window !== 'undefined') window.scrollTo = () => undefined;

// Ленивые маршруты и чанки грузятся медленно при параллельном прогоне: даём findBy*/waitFor больше времени
configure({ asyncUtilTimeout: 5000 });

// jsdom не реализует ResizeObserver (его зовут доска карты симулятора и MUI): заглушка без наблюдения
if (typeof window !== 'undefined' && typeof window.ResizeObserver === 'undefined') {
  window.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
}
