import type { BitTone } from '../ui/bitVoice';
import type { PracticeLang, RunOutcome } from './task';

interface Line {
  text: string;
  tone: BitTone;
  move?: 'hop' | 'shake' | 'nod' | 'tilt';
}

/** Что Бит говорит после запуска SQL-запроса. */
const sqlRunLine = (outcome: RunOutcome, checkLabel: string): Line => {
  if (outcome.loadError) {
    return /syntax error/.test(outcome.loadError)
      ? { tone: 'calm', text: 'PostgreSQL споткнулся о синтаксис. Стрелка в ошибке показывает место — часто это запятая или пропущенное ключевое слово.', move: 'tilt' }
      : { tone: 'calm', text: 'Запрос не выполнился. Сверь имена таблиц и колонок со схемой — она над редактором.', move: 'tilt' };
  }
  if (outcome.results.some((r) => r.status === 'timeout')) {
    return { tone: 'focus', text: 'Запрос не уложился во время. Нет ли лишнего декартова произведения или бесконечной рекурсии?', move: 'tilt' };
  }
  if (outcome.passed === outcome.total) {
    return outcome.kind === 'examples'
      ? { tone: 'focus', text: `Пример сходится! Теперь «${checkLabel}» — там NULL, дубликаты и пустые таблицы.`, move: 'nod' }
      : { tone: 'cheer', text: 'Все тесты зелёные! Проговори, почему запрос верный и какой индекс ему поможет.', move: 'hop' };
  }
  if (outcome.results.some((r) => r.status === 'error')) {
    return { tone: 'calm', text: 'На каких-то данных запрос падает. Открой красный тест — там данные и ошибка.' };
  }
  if (outcome.results.some((r) => r.note?.includes('колонок'))) {
    return { tone: 'calm', text: 'Не то число колонок. Сверь SELECT со списком колонок результата.' };
  }
  if (outcome.results.some((r) => r.note?.includes('ORDER BY'))) {
    return { tone: 'focus', text: 'Строки верные, а порядок нет. Проверь ORDER BY: направление и ключ для равных значений.', move: 'tilt' };
  }
  return outcome.passed === 0
    ? { tone: 'calm', text: 'Строки не сходятся. Открой тест: лишние и пропавшие строки подсвечены.' }
    : { tone: 'focus', text: `Почти: ${outcome.passed} из ${outcome.total}. Упавший тест обычно про NULL, дубликаты или пустую таблицу.` };
};

/** Что Бит говорит после запуска кода. */
export const runLine = (outcome: RunOutcome, checkLabel = 'Проверить', lang: PracticeLang = 'python'): Line | null => {
  if (outcome.stopped) return null;
  if (lang === 'sql') return sqlRunLine(outcome, checkLabel);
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
