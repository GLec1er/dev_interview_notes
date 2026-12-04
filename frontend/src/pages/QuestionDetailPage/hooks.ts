import { useCallback, useEffect, useRef, useState } from 'react';
import { storage } from '../../lib/storage';
import { layout } from '../../theme/tokens';
import { bitSay } from '../../components/ui/bitVoice';

/** id раздела, который сейчас читают: последний заголовок, ушедший выше середины верхней трети экрана. */
export const useActiveSection = (ids: string[]): string | null => {
  const [active, setActive] = useState<string | null>(null);
  const key = ids.join('|');

  useEffect(() => {
    const list = key ? key.split('|') : [];
    if (list.length === 0) return undefined;
    let frame = 0;
    const update = () => {
      frame = 0;
      const line = layout.headerHeight + Math.min(160, window.innerHeight * 0.25);
      let current: string | null = null;
      for (const id of list) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= line) current = id;
      }
      // Долистали до конца: подсвечиваем последний раздел, даже если он короткий
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) {
        current = list[list.length - 1];
      }
      setActive(current);
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [key]);

  return active;
};

export const scrollToId = (id: string) => {
  const el = document.getElementById(id);
  if (!el) return;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  window.history.replaceState(null, '', `#${id}`);
};

const isTypingTarget = (target: EventTarget | null) => {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);
};

/**
 * Горячие клавиши страницы. Ключи — `KeyboardEvent.code` (KeyN, KeyP…): работают и в русской раскладке.
 * Не срабатывают при наборе текста, с модификаторами и при открытом диалоге.
 */
export const useHotkeys = (handlers: Record<string, (() => void) | undefined>, enabled = true) => {
  const ref = useRef(handlers);
  useEffect(() => {
    ref.current = handlers;
  });

  useEffect(() => {
    if (!enabled) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTypingTarget(event.target) || document.querySelector('[role="dialog"]')) return;
      const handler = ref.current[event.code];
      if (!handler) return;
      event.preventDefault();
      handler();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled]);
};

const PRACTICE_KEY = 'question-practice-mode';

/** Режим тренировки: ответ скрыт, пока его не откроют. Выбор запоминается в браузере. */
export const usePracticeMode = () => {
  const [enabled, setEnabled] = useState(() => storage.get(PRACTICE_KEY) === '1');
  const toggle = useCallback(() => {
    const next = !enabled;
    storage.set(PRACTICE_KEY, next ? '1' : '0');
    setEnabled(next);
    bitSay(
      next ? 'Режим тренировки! Сначала ответь сам, потом открывай разбор.' : 'Тренировка выключена: разбор открыт сразу.',
      next ? 'focus' : 'calm',
    );
  }, [enabled]);
  return { enabled, toggle };
};
