import { type RefObject, useEffect } from 'react';
import { bitMove, bitSay, isBitBusy, pickLine, setBitSleeping, setBitTyping } from './bitVoice';
import { DIZZY_LINES, greetingLine, RETURN_LINES, WAKE_LINES } from './bitReactions';

/** Тишина, после которой Бит засыпает. */
export const SLEEP_AFTER_MS = 90_000;
/** Отлучка из вкладки, после которой Бит здоровается заново. */
const AWAY_MS = 3 * 60_000;
/** Столько кликов за окно — и Бит кружится. */
const RAPID_CLICKS = 6;
const RAPID_WINDOW_MS = 1600;
const DIZZY_COOLDOWN_MS = 20_000;
const TYPING_IDLE_MS = 1400;

const INTERACTIVE = 'button, a, input, select, textarea, label, [role="button"], [role="option"], [role="tab"], [role="checkbox"], [role="switch"], [role="menuitem"]';
const TEXT_ENTRY = 'input:not([type="checkbox"]):not([type="radio"]):not([type="button"]), textarea, [contenteditable="true"]';

/**
 * Глобальные «чувства» Бита: смотрит в сторону нажатой кнопки, кружится от частых кликов,
 * кивает, пока пользователь печатает, засыпает от тишины и радуется возвращению.
 * Подключается один раз — там, где живёт Бит в шапке.
 */
export const useBitSenses = (selfRef: RefObject<HTMLElement | null>) => {
  useEffect(() => {
    let clicks: number[] = [];
    let lastDizzy = 0;
    let asleep = false;
    let hiddenAt = 0;
    let lastReset = 0;
    let idleTimer = 0;
    let typingTimer = 0;
    let greetTimer = 0;

    const scheduleSleep = () => {
      window.clearTimeout(idleTimer);
      lastReset = Date.now();
      idleTimer = window.setTimeout(() => {
        if (document.visibilityState !== 'visible' || isBitBusy()) return scheduleSleep();
        asleep = true;
        setBitSleeping(true);
      }, SLEEP_AFTER_MS);
    };

    const wake = () => {
      if (asleep) {
        asleep = false;
        setBitSleeping(false);
        bitSay(pickLine('wake', WAKE_LINES), 'cheer', { move: 'wake', priority: 0 });
      }
      scheduleSleep();
    };

    const onPointerDown = (e: PointerEvent) => {
      wake();
      const now = Date.now();
      clicks = clicks.filter((t) => now - t < RAPID_WINDOW_MS);
      clicks.push(now);
      if (clicks.length >= RAPID_CLICKS && now - lastDizzy > DIZZY_COOLDOWN_MS) {
        lastDizzy = now;
        clicks = [];
        bitSay(pickLine('dizzy', DIZZY_LINES), 'fire', { move: 'spin', priority: 0 });
        return;
      }
      const target = e.target instanceof Element ? e.target : null;
      const self = selfRef.current;
      if (!target || !self || self.contains(target) || !target.closest(INTERACTIVE)) return;
      // косится на нажатую кнопку
      const me = self.getBoundingClientRect();
      bitMove(e.clientX < me.left + me.width / 2 ? 'glanceL' : 'glanceR');
    };

    const onKeyDown = (e: KeyboardEvent) => {
      wake();
      const target = e.target instanceof Element ? e.target : null;
      if (!target?.matches(TEXT_ENTRY) || e.metaKey || e.ctrlKey) return;
      setBitTyping(true);
      window.clearTimeout(typingTimer);
      typingTimer = window.setTimeout(() => setBitTyping(false), TYPING_IDLE_MS);
    };

    const onActivity = () => {
      // Движение мыши и прокрутка будят, но таймер сна перезапускают не чаще раза в пару секунд
      if (asleep) wake();
      else if (Date.now() - lastReset > 2000) scheduleSleep();
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        return;
      }
      if (hiddenAt && Date.now() - hiddenAt > AWAY_MS) {
        asleep = false;
        setBitSleeping(false);
        bitSay(pickLine('return', RETURN_LINES), 'cheer', { move: 'wake', priority: 0 });
      }
      hiddenAt = 0;
      scheduleSleep();
    };

    // Приветствие по времени суток — раз за сессию браузера
    try {
      if (!window.sessionStorage.getItem('bit:greeted')) {
        // флаг ставим, только когда Бит действительно поздоровался: эффект может перезапуститься раньше
        greetTimer = window.setTimeout(() => {
          try {
            window.sessionStorage.setItem('bit:greeted', '1');
          } catch {
            /* без хранилища поздороваемся и в следующий раз */
          }
          bitSay(greetingLine(new Date().getHours()), 'cheer', { priority: 0 });
        }, 1500);
      }
    } catch {
      /* хранилище недоступно: обойдёмся без приветствия */
    }

    scheduleSleep();
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('pointermove', onActivity, { passive: true });
    window.addEventListener('scroll', onActivity, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearTimeout(idleTimer);
      window.clearTimeout(typingTimer);
      window.clearTimeout(greetTimer);
      setBitTyping(false);
      setBitSleeping(false);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('pointermove', onActivity);
      window.removeEventListener('scroll', onActivity);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [selfRef]);
};
