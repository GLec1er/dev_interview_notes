import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

afterEach(() => cleanup());

// jsdom не реализует scrollTo (его вызывает ScrollRestoration)
window.scrollTo = () => undefined;
