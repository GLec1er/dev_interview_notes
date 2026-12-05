import { useEffect, useRef } from 'react';
import { useStreak } from '../../queries/study';
import type { StudyStreak } from '../../types';
import { bitSay } from '../ui/bitVoice';
import { cheerFor, loadSeen, saveSeen, todayOf } from './study';

/** Бит отмечает выполненную цель на день и продолжение серии — раз в день, без напоминаний. */
export const StudyCheers = () => {
  const { data } = useStreak();
  const prev = useRef<StudyStreak | undefined>(undefined);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!data) return;
    const cheer = cheerFor(prev.current, data, loadSeen());
    prev.current = data;
    if (!cheer) return;
    saveSeen(cheer.kinds, todayOf(data));
    // Чуть позже реакции на саму оценку, чтобы не перебить её на полуслове
    timer.current = window.setTimeout(() => bitSay(cheer.text, cheer.tone, { move: 'spin' }), 900);
  }, [data]);

  useEffect(() => () => window.clearTimeout(timer.current), []);
  return null;
};
