import { pickLine } from '../ui/bitVoice';
import type { BitTone } from '../ui/bitVoice';
import { plural } from '../../utils/difficulty';
import type { ConstructorKind, Question } from '../../types';
import type { InterviewSession, SelfMark } from './session';
import { isAnswered, scoreOf, STRONG_SCORE } from './session';

/** Реплики Бита-интервьюера. */

type Line = { text: string; tone: BitTone };
const Q: [string, string, string] = ['вопрос', 'вопроса', 'вопросов'];

export const INTERVIEW_ROLE = 'Бит · интервьюер';

export const SETUP_LINE = 'Сегодня я интервьюер. Выбери, сколько вопросов и какой сложности, — и начнём.';

export const startLine = (count: number): Line => ({
  tone: 'cheer',
  text: `Начинаем! ${count} ${plural(count, Q)}. Отвечай так, будто я сижу напротив.`,
});

const BY_DIFFICULTY: Record<Question['difficulty'], { tone: BitTone; lines: string[] }> = {
  easy: { tone: 'calm', lines: ['Разминочный. Ответь коротко и по делу.', 'Простой — значит, проверяют базу. Не торопись.'] },
  medium: { tone: 'focus', lines: ['Классика собеседований. Сначала определение, потом пример.', 'Такой спрашивают часто. Расскажи, как это устроено внутри.'] },
  hard: { tone: 'fire', lines: ['Со звёздочкой. Проговори идею, детали подтянутся.', 'Сложный. Если не уверен — рассуждай вслух, это тоже засчитывается.'] },
};

export const questionLine = (index: number, total: number, question: Question, revisit: boolean): Line => {
  const head = `Вопрос ${index + 1} из ${total}.`;
  if (revisit) return { tone: 'calm', text: `${head} Возвращаемся — можно дополнить ответ.` };
  if (total > 1 && index === total - 1) return { tone: 'fire', text: `${head} Последний! Финишная прямая.` };
  const { tone, lines } = BY_DIFFICULTY[question.difficulty] ?? BY_DIFFICULTY.medium;
  return { tone, text: `${head} ${pickLine(`iq:${question.difficulty}`, lines)}` };
};

export const SILENCE_LINES = [
  'Тишина в эфире… Начни с того, что точно знаешь.',
  'Застрял? Назови, для чего это нужно, — дальше пойдёт легче.',
  'Можно надиктовать ответ: жми «Надиктовать», я послушаю.',
];

export const selfLine = (mark: SelfMark): Line =>
  mark === 'knew'
    ? { tone: 'cheer', text: pickLine('self:knew', ['Чётко! Записываю в сильные стороны.', 'Уверенный ответ. Следующий!']) }
    : mark === 'partial'
      ? { tone: 'focus', text: pickLine('self:partial', ['Наполовину — уже хорошо. Глянь эталон и добей пробел.', 'Записал «частично». После собеседования вернёмся.']) }
      : { tone: 'calm', text: pickLine('self:missed', ['Не страшно, на собеседовании такое бывает. Отмечу на повтор.', 'Честно — это плюс. Разберём после итогов.']) };

export const reviewLine = (score: number): Line =>
  score >= 9
    ? { tone: 'cheer', text: `${score}/10! Я бы тебя нанял.` }
    : score >= STRONG_SCORE
      ? { tone: 'cheer', text: `${score}/10 — хороший ответ. Глянь, что ИИ советует добавить.` }
      : score >= 5
        ? { tone: 'focus', text: `${score}/10. База есть, но интервьюер копнул бы глубже — смотри «Чего не хватает».` }
        : { tone: 'fire', text: `${score}/10. Не расстраивайся: открой эталон и попробуй ещё раз своими словами.` };

/** Вопрос-конструктор: объявляем формат вместо обычной подсказки по сложности. */
export const buildQuestionLine = (index: number, total: number, revisit: boolean, withText = false, kind: ConstructorKind = 'sequence'): Line => {
  const head = `Вопрос ${index + 1} из ${total}.`;
  if (revisit) return { tone: 'calm', text: `${head} Возвращаемся к ${kind === 'schema' ? 'схеме' : 'сборке'}.` };
  if (kind === 'schema') {
    return {
      tone: 'focus',
      text: `${head} ${
        withText
          ? 'Две части: разложи поля по таблицам и отметь внешние ключи, потом объясни словами. Итог — среднее.'
          : pickLine('schema:start', [
              'Тут схема БД: разложи поля по таблицам и отметь внешние ключи. Лишние поля не бери.',
              'Задание-схема. Каждый факт — в одной таблице, ключ — на стороне «много».',
            ])
      }`,
    };
  }
  if (withText) {
    return {
      tone: 'focus',
      text: `${head} ${pickLine('build:text', [
        'Две части: собери алгоритм из блоков, потом объясни словами то, что спрошено. Итог — среднее.',
        'Сначала конструктор, потом пара фраз своими словами. Оцениваю обе части.',
      ])}`,
    };
  }
  return {
    tone: 'focus',
    text: `${head} ${pickLine('build:start', [
      'Тут конструктор: собери алгоритм из блоков. Следи за порядком и вложенностью, лишние блоки не бери.',
      'Задание-конструктор. Сначала что завести до цикла, потом тело цикла — с отступом.',
    ])}`,
  };
};

/** Задача с кодом: две части — функция (или SQL-запрос) на тестах и объяснение подхода. */
export const codeQuestionLine = (index: number, total: number, revisit: boolean, lang: 'python' | 'sql' = 'python'): Line => {
  const head = `Вопрос ${index + 1} из ${total}.`;
  if (revisit) return { tone: 'calm', text: `${head} ${lang === 'sql' ? 'Возвращаемся к запросу.' : 'Возвращаемся к коду.'}` };
  if (lang === 'sql') {
    return {
      tone: 'focus',
      text: `${head} ${pickLine('sql:start', [
        'Пишем SQL! Запрос проверят на нескольких наборах данных, потом объясни, почему он верный. Итог — среднее.',
        'Задача с базой: «Запустить» гоняет пример сколько угодно, «Сдать код» — один раз на все наборы данных.',
      ])}`,
    };
  }
  return {
    tone: 'focus',
    text: `${head} ${pickLine('code:start', [
      'Пишем код! Функцию проверят тесты, потом объясни подход и сложность. Итог — среднее.',
      'Задача с редактором: «Запустить» гоняет примеры сколько угодно, «Сдать код» — один раз на все тесты.',
    ])}`,
  };
};

export const CODE_SILENCE_LINES = [
  'Начни с простого решения, которое проходит примеры, — оптимизировать будем потом.',
  'Проговори себе вход и выход функции. Какой краевой случай самый коварный?',
  '«Запустить» ничего не стоит: прогоняй примеры, сколько нужно.',
];

export const SQL_SILENCE_LINES = [
  'Начни с запроса, который даёт пример, — потом подумай про NULL, дубликаты и пустые таблицы.',
  'Какие колонки в ответе и сколько строк должно выйти? С этого удобно начать.',
  '«Запустить» ничего не стоит: смотри, что вернул запрос, и поправляй.',
];

/** Код сдан: балл по тестам. */
export const codeLine = (score: number, passed: number, total: number): Line =>
  passed === total
    ? { tone: 'cheer', text: `Все ${total} тестов прошли — ${score}/10! Теперь объясни, почему это работает и сколько стоит.` }
    : score >= 5
      ? { tone: 'focus', text: `Тесты ${passed} из ${total}, ${score}/10. В объяснении скажи, какой случай упустил.` }
      : { tone: 'fire', text: `Тесты ${passed} из ${total}. Не беда: объясни идею — за неё тоже баллы.` };

export const BUILD_SILENCE_LINES = [
  'С чего начинается алгоритм? Найди блок, который нужен до цикла.',
  'Тело цикла сдвигается вправо: кнопка с отступом или Alt+→.',
  'Не всё в блоках нужно: пара шагов там для отвода глаз.',
];

export const SCHEMA_SILENCE_LINES = [
  'Спроси себя про каждое поле: от чего оно зависит? Туда его и клади.',
  'Внешний ключ живёт на стороне «много»: у заказа есть клиент, а не наоборот.',
  'Не всё из списка нужно: пара полей нарушает нормальные формы.',
];

/** Сборка проверена по эталону. */
export const buildLine = (score: number, kind: ConstructorKind = 'sequence'): Line =>
  kind === 'schema'
    ? score >= 9
      ? { tone: 'cheer', text: `${score}/10! Схема как из учебника.` }
      : score >= STRONG_SCORE
        ? { tone: 'cheer', text: `${score}/10 — почти идеально. Посмотри, какое поле подвело.` }
        : score >= 5
          ? { tone: 'focus', text: `${score}/10. Таблицы угаданы, но поля или ключи хромают — смотри пометки.` }
          : { tone: 'fire', text: `${score}/10. Открой эталон и пройди по зависимостям полей, потом соберём ещё раз.` }
    : score >= 9
    ? { tone: 'cheer', text: `${score}/10! Алгоритм собран как по учебнику.` }
    : score >= STRONG_SCORE
      ? { tone: 'cheer', text: `${score}/10 — почти идеально. Посмотри, какая строка подвела.` }
      : score >= 5
        ? { tone: 'focus', text: `${score}/10. Каркас верный, но порядок или вложенность хромают — смотри пометки.` }
        : { tone: 'fire', text: `${score}/10. Открой эталон и пройди алгоритм по шагам, потом соберём ещё раз.` };

/** Обе части задания с текстом оценены: итог — среднее. */
export const combinedLine = (score: number, build: number, text: number, kind: ConstructorKind | 'code' = 'sequence'): Line => {
  const parts = `${kind === 'code' ? 'Тесты' : kind === 'schema' ? 'Схема' : 'Сборка'} ${build}, объяснение ${text}`;
  return score >= STRONG_SCORE
    ? { tone: 'cheer', text: `Итог ${score}/10. ${parts} — так и отвечают на собеседовании.` }
    : score >= 5
      ? { tone: 'focus', text: `Итог ${score}/10. ${parts}: подтяни слабую часть, и будет зачёт.` }
      : { tone: 'fire', text: `Итог ${score}/10. ${parts}. Открой эталон и разбери обе части.` };
};

export const REVIEW_FAILED: Line = { tone: 'calm', text: 'ИИ не ответил. Оцени себя сам — это тоже считается.' };

/** Эталон открыт до ответа: вопрос не засчитан. */
export const revealLine = (): Line => ({
  tone: 'calm',
  text: pickLine('reveal', [
    'Подсмотрел — значит, «не прошёл». Зато теперь запомнишь: прочитай и перескажи своими словами.',
    'Засчитываю как «не прошёл». На настоящем собеседовании шпаргалки не будет — разберём после итогов.',
  ]),
});
export const DICTATION_LINE: Line = { tone: 'focus', text: 'Слушаю! Говори как на настоящем собеседовании.' };

export const resultsLine = (session: InterviewSession): Line => {
  const results = session.ids.map((id) => session.results[id]);
  const answered = results.filter(isAnswered).length;
  const strong = results.filter((r) => r?.self === 'knew' || (scoreOf(r) ?? 0) >= STRONG_SCORE).length;
  const total = session.ids.length;
  if (!answered) return { tone: 'calm', text: 'Ни одного ответа — ничего, такое собеседование тоже чему-то учит. Попробуем ещё раз?' };
  if (strong === total) return { tone: 'cheer', text: `Все ${total} — уверенно. Оффер почти в кармане!` };
  if (strong * 2 >= total) return { tone: 'cheer', text: `Уверенно на ${strong} из ${total}. Добей остальные — и можно на реальное собеседование.` };
  return { tone: 'focus', text: `Ответов: ${answered} из ${total}, уверенно — ${strong}. Ниже список, что повторить.` };
};

export const markedLine = (count: number): Line => ({
  tone: 'cheer',
  text: `Отметил ${count} ${plural(count, Q)} как пройденные. Прогресс растёт!`,
});

/** Интервьюер задаёт уточнение по ответу кандидата. */
export const followUpAskLine = (question: string, second = false): Line => ({
  tone: 'focus',
  text: `${second ? 'И ещё одно' : 'Уточню'}: ${question}`,
});

/** Ответ проверен, и у интервьюера есть уточнение. */
export const reviewFollowUpLine = (score: number, question: string): Line => ({
  tone: score >= STRONG_SCORE ? 'cheer' : 'focus',
  text: `${score}/10. ${pickLine('fu:ask', ['А теперь уточню', 'Хорошо, копну глубже', 'Пара вопросов по ответу'])}: ${question}`,
});

/** Уточнения закончились: итог вопроса. */
export const followUpScoredLine = (final: number, skipped: boolean): Line =>
  skipped
    ? { tone: 'calm', text: `Честное «не знаю» лучше выдумки. Итог по вопросу — ${final}/10.` }
    : final >= STRONG_SCORE
      ? { tone: 'cheer', text: `Уточнение выдержал! Итог по вопросу — ${final}/10.` }
      : { tone: 'focus', text: `Итог по вопросу — ${final}/10. Загляни в комментарий к уточнению.` };

// ==================== Таймер и собеседование «как в компании» ====================

const GRADE_LABEL: Record<string, string> = { junior: 'Junior', middle: 'Middle', senior: 'Senior' };
export const gradeLabel = (grade: string) => GRADE_LABEL[grade] ?? grade;

export const mockStartLine = (company: string, grade: string, count: number, minutes: number): Line => ({
  tone: 'cheer',
  text: `Собеседование в ${company} на ${gradeLabel(grade)}: ${count} ${plural(count, Q)}, ${minutes} минут. Я сегодня интервьюер — поехали!`,
});

export const QUESTION_WARN_LINE: Line = { tone: 'focus', text: 'Ещё минутка — подводи к выводу.' };
export const QUESTION_OVER_LINE: Line = { tone: 'calm', text: 'Время на вопрос вышло. Договаривай, но в отчёте отмечу перерасход.' };
export const QUESTION_STRICT_LINE: Line = { tone: 'fire', text: 'Время! Сдаю ответ как есть — дальше.' };
export const TOTAL_WARN_LINE: Line = { tone: 'focus', text: 'До конца собеседования пять минут.' };
export const TOTAL_OVER_LINE: Line = { tone: 'calm', text: 'Время собеседования вышло. Завершим или возьмём ещё десять минут?' };
