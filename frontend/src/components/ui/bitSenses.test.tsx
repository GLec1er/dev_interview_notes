import { useRef } from 'react';
import { act, fireEvent, render, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bitSay, holdBitMood, resetBitForTests, useBitPose, useBitVoice } from './bitVoice';
import { SLEEP_AFTER_MS, useBitSenses } from './bitSenses';

const Senses = () => {
  const ref = useRef<HTMLElement | null>(null);
  useBitSenses(ref);
  return (
    <>
      <span ref={ref}>bit</span>
      <button type="button">кнопка</button>
      <textarea aria-label="ответ" />
    </>
  );
};

beforeEach(() => {
  resetBitForTests();
  window.sessionStorage.setItem('bit:greeted', '1');
});
afterEach(() => vi.useRealTimers());

describe('Bit voice', () => {
  it('background line does not interrupt a fresh page line, but a page line always speaks', () => {
    const { result } = renderHook(() => useBitVoice());
    act(() => bitSay('реплика страницы', 'focus'));
    act(() => bitSay('фоновая', 'calm', { priority: 0 }));
    expect(result.current?.text).toBe('реплика страницы');
    act(() => bitSay('ещё реплика страницы', 'cheer'));
    expect(result.current?.text).toBe('ещё реплика страницы');
  });

  it('moves by tone and keeps thinking while held', () => {
    const { result } = renderHook(() => useBitPose());
    act(() => bitSay('ура', 'cheer'));
    expect(result.current.move).toBe('hop');
    act(() => bitSay('жёстко', 'fire'));
    expect(result.current.move).toBe('shake');
    let release = () => {};
    act(() => {
      release = holdBitMood('thinking');
    });
    expect(result.current.mood).toBe('thinking');
    act(() => release());
    expect(result.current.mood).toBe('idle');
  });
});

describe('Bit senses', () => {
  it('spins and speaks after a burst of clicks', () => {
    const { result } = renderHook(() => ({ pose: useBitPose(), voice: useBitVoice() }));
    const { getByRole } = render(<Senses />);
    act(() => {
      for (let i = 0; i < 6; i++) fireEvent.pointerDown(getByRole('button'));
    });
    expect(result.current.pose.move).toBe('spin');
    expect(result.current.voice?.tone).toBe('fire');
  });

  it('glances at a pressed button', () => {
    const { result } = renderHook(() => useBitPose());
    const { getByRole } = render(<Senses />);
    act(() => {
      fireEvent.pointerDown(getByRole('button'), { clientX: -100 });
    });
    expect(result.current.move).toBe('glanceL');
  });

  it('listens while the user types and stops after a pause', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useBitPose());
    const { getByLabelText } = render(<Senses />);
    act(() => {
      fireEvent.keyDown(getByLabelText('ответ'), { key: 'a' });
    });
    expect(result.current.mood).toBe('listening');
    act(() => vi.advanceTimersByTime(2000));
    expect(result.current.mood).toBe('idle');
  });

  it('falls asleep after silence and wakes up on activity', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => ({ pose: useBitPose(), voice: useBitVoice() }));
    render(<Senses />);
    act(() => vi.advanceTimersByTime(SLEEP_AFTER_MS + 10));
    expect(result.current.pose.mood).toBe('sleeping');
    act(() => {
      fireEvent.pointerMove(document);
    });
    expect(result.current.pose.mood).toBe('idle');
    expect(result.current.pose.move).toBe('wake');
    expect(result.current.voice?.text).toBeTruthy();
  });

  it('does not fall asleep while dictation is held', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useBitPose());
    render(<Senses />);
    let release = () => {};
    act(() => {
      release = holdBitMood('listening');
    });
    act(() => vi.advanceTimersByTime(SLEEP_AFTER_MS * 2));
    expect(result.current.mood).toBe('listening');
    act(() => release());
  });
});
