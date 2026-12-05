import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup, configure } from '@testing-library/react';

afterEach(() => cleanup());

// jsdom не реализует scrollTo (его вызывает ScrollRestoration); в node-окружении (PGlite) window нет
if (typeof window !== 'undefined') window.scrollTo = () => undefined;

// Ленивые маршруты и чанки грузятся медленно при параллельном прогоне: даём findBy*/waitFor больше времени
configure({ asyncUtilTimeout: 5000 });
