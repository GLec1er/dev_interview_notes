import type { BitTone } from '../ui/bitVoice';
import type { RunOutcome } from './task';

interface Line {
  text: string;
  tone: BitTone;
  move?: 'hop' | 'shake' | 'nod' | 'tilt';
}

/** Что Бит говорит после запуска кода. */
export const runLine = (outcome: RunOutcome, checkLabel = 'Проверить'): Line | null => {
  if (outcome.stopped) return null;
  if (outcome.loadError) {
    return /SyntaxError|IndentationError/.test(outcome.loadError)
      ? { tone: 'calm', text: 'Python споткнулся о синтаксис. Посмотри на строку из ошибки — часто это двоеточие или отступ.', move: 'tilt' }
      : { tone: 'calm', text: 'Код упал ещё до тестов. Ошибка внизу подскажет строку.', move: 'tilt' };
  }
  if (outcome.results.some((r) => r.status === 'timeout')) {
    return { tone: 'focus', text: 'Тест не уложился во время. Бесконечный цикл или решение медленнее, чем нужно?', move: 'tilt' };
  }
  if (outcome.passed === outcome.total) {
    return outcome.kind === 'examples'
      ? { tone: 'focus', text: `Примеры проходят! Теперь «${checkLabel}» — там краевые случаи.`, move: 'nod' }
      : { tone: 'cheer', text: 'Все тесты зелёные! Проговори сложность — и задача твоя.', move: 'hop' };
  }
  if (outcome.results.some((r) => r.status === 'error')) {
    return { tone: 'calm', text: 'Где-то исключение. Открой красный тест — там вход и трассировка.' };
  }
  if (outcome.passed === 0) {
    // функция везде вернула None: частая ошибка — print вместо return
    const allNone = outcome.results.length > 0 && outcome.results.every((r) => r.got === 'null');
    return allNone
      ? { tone: 'calm', text: 'Функция возвращает None. Может, там print вместо return?' }
      : { tone: 'calm', text: 'Пока мимо. Открой первый тест и сравни «Ожидалось» с «Получено».' };
  }
  return { tone: 'focus', text: `Почти: ${outcome.passed} из ${outcome.total}. Посмотри на упавший тест — обычно это краевой случай.` };
};
