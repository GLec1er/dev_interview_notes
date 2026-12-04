import type { ContentBlock, ConstructorMode, ConstructorPiece, ConstructorStep } from '../../../types';

/** Задание-конструктор вида «алгоритм из блоков» (задача Парсонса). */
export interface SequenceTask {
  prompt: string;
  pieces: ConstructorPiece[];
  mode: ConstructorMode;
  /** with_text: что объяснить словами рядом со сборкой. */
  textPrompt?: string;
}

/** Строка собранного решения: какой кусок и на каком уровне вложенности. */
export interface PlacedStep {
  id: string;
  indent: number;
}

export const MAX_INDENT = 3;

/** Пометка строки после сдачи: на месте / не та вложенность / не на своём месте / лишний блок. */
export type StepMark = 'ok' | 'indent' | 'order' | 'extra';

export interface SequenceScore {
  /** 0..10, как у оценки ИИ: 8–10 «Прошёл», 5–7 «Частично», 0–4 «Не прошёл». */
  score: number;
  marks: StepMark[];
  /** Шаги эталона, которых нет в решении. */
  missing: string[];
}

const isConstructor = (b: ContentBlock | undefined) => b?.type === 'constructor' && b.data?.kind === 'sequence';

/** Задание-конструктор в блоках вопроса, если оно есть. */
export const findSequenceTask = (blocks: ContentBlock[] | undefined): SequenceTask | null => {
  const block = blocks?.find((b) => isConstructor(b) && Array.isArray(b.data?.pieces) && b.data!.pieces!.length > 0);
  if (!block) return null;
  const textPrompt = block.data?.text_prompt?.trim();
  return {
    prompt: block.data?.prompt ?? 'Соберите решение из блоков',
    pieces: block.data!.pieces!,
    // with_text без формулировки текстовой части превращается в обычную сборку
    mode: block.data?.mode === 'with_text' && textPrompt ? 'with_text' : 'replace',
    ...(textPrompt ? { textPrompt } : {}),
  };
};

/** Эталон сборки в блоках ответа. */
export const findSequenceSolution = (blocks: ContentBlock[] | undefined): ConstructorStep[] | null => {
  const block = blocks?.find((b) => isConstructor(b) && Array.isArray(b.data?.solution) && b.data!.solution!.length > 0);
  return block ? block.data!.solution! : null;
};

/** Блоки вопроса без конструктора: его рисует сам сборщик, а не текст условия. */
export const withoutConstructor = (blocks: ContentBlock[]) => blocks.filter((b) => b.type !== 'constructor');

/** Индексы в `a`, входящие в одну из наибольших общих подпоследовательностей `a` и `b`. */
const lcsIndices = (a: string[], b: string[]): Set<number> => {
  const dp = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const picked = new Set<number>();
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      picked.add(i);
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }
  return picked;
};

/**
 * Балл сборки: 10 × (НОП с эталоном) / число шагов, с округлением вниз;
 * минус 1 за каждую неверную вложенность среди шагов на месте, минус 2 за каждый лишний блок.
 */
export const scoreSequence = (solution: ConstructorStep[], attempt: PlacedStep[]): SequenceScore => {
  const byId = new Map(solution.map((s) => [s.id, s]));
  const steps = attempt.filter((p) => byId.has(p.id));
  const inOrder = lcsIndices(
    steps.map((p) => p.id),
    solution.map((s) => s.id),
  );

  let k = 0;
  let indentErrors = 0;
  let extra = 0;
  const marks = attempt.map((p): StepMark => {
    const ref = byId.get(p.id);
    if (!ref) {
      extra++;
      return 'extra';
    }
    const placed = inOrder.has(k++);
    if (!placed) return 'order';
    if (ref.indent !== p.indent) {
      indentErrors++;
      return 'indent';
    }
    return 'ok';
  });

  const used = new Set(attempt.map((p) => p.id));
  const base = solution.length ? Math.floor((10 * inOrder.size) / solution.length) : 0;
  return {
    score: Math.max(0, Math.min(10, base - indentErrors - 2 * extra)),
    marks,
    missing: solution.filter((s) => !used.has(s.id)).map((s) => s.id),
  };
};

/** Перестановка строки решения: перенос с позиции from на to. */
export const moveStep = (order: PlacedStep[], from: number, to: number): PlacedStep[] => {
  if (from === to || from < 0 || to < 0 || from >= order.length || to >= order.length) return order;
  const next = [...order];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
};

/** Сдвиг вложенности: не глубже предыдущей строки + 1 и не больше MAX_INDENT. */
export const shiftIndent = (order: PlacedStep[], index: number, delta: number): PlacedStep[] => {
  const step = order[index];
  if (!step) return order;
  const limit = index === 0 ? 0 : Math.min(MAX_INDENT, order[index - 1].indent + 1);
  const indent = Math.max(0, Math.min(limit, step.indent + delta));
  if (indent === step.indent) return order;
  return order.map((s, i) => (i === index ? { ...s, indent } : s));
};

/** Новая строка встаёт на уровень предыдущей: так тело цикла собирается без лишних нажатий. */
export const insertStep = (order: PlacedStep[], id: string, at = order.length): PlacedStep[] => {
  const pos = Math.max(0, Math.min(at, order.length));
  const indent = pos === 0 ? 0 : order[pos - 1].indent;
  return [...order.slice(0, pos), { id, indent }, ...order.slice(pos)];
};
