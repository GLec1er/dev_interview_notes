import type { ContentBlock, ConstructorMode, ConstructorPiece, SchemaTableRef } from '../../../types';

/** Задание-конструктор вида «схема БД»: таблицы заданы, поля и внешние ключи раскладывает кандидат. */
export interface SchemaTask {
  prompt: string;
  tables: string[];
  pieces: ConstructorPiece[];
  mode: ConstructorMode;
  /** with_text: что объяснить словами рядом со сборкой. */
  textPrompt?: string;
}

/** Поле в собранной схеме: какой кусок, в какой таблице и на какую таблицу ссылается. */
export interface PlacedField {
  id: string;
  table: string;
  ref?: string;
}

/** Пометка поля после сдачи: в своей таблице / не в той таблице / лишнее поле. */
export type FieldPlace = 'ok' | 'table' | 'extra';
/** Пометка ссылки у поля на своём месте: верная / не та или лишняя / не отмечена. */
export type RefMark = 'ok' | 'wrong' | 'missing';

export interface FieldMark {
  place: FieldPlace;
  ref?: RefMark;
}

export interface SchemaScore {
  /** 0..10, как у оценки ИИ: 8–10 «Прошёл», 5–7 «Частично», 0–4 «Не прошёл». */
  score: number;
  /** Пометки в порядке `placed`. */
  marks: FieldMark[];
  /** Поля эталона, которых нет в своей таблице, вида `orders.customer_id`. */
  missing: string[];
  fields: { ok: number; total: number };
  refs: { ok: number; total: number };
}

const schemaBlock = (b: ContentBlock | undefined) => b?.type === 'constructor' && b.data?.kind === 'schema';

/** Задание «схема БД» в блоках вопроса, если оно есть. */
export const findSchemaTask = (blocks: ContentBlock[] | undefined): SchemaTask | null => {
  const block = blocks?.find((b) => schemaBlock(b) && Boolean(b.data?.pieces?.length) && Boolean(b.data?.tables?.length));
  if (!block) return null;
  const textPrompt = block.data?.text_prompt?.trim();
  return {
    prompt: block.data?.prompt ?? 'Разложите поля по таблицам',
    tables: block.data!.tables!,
    pieces: block.data!.pieces!,
    // with_text без формулировки текстовой части превращается в обычную сборку
    mode: block.data?.mode === 'with_text' && textPrompt ? 'with_text' : 'replace',
    ...(textPrompt ? { textPrompt } : {}),
  };
};

/** Эталонная схема в блоках ответа. */
export const findSchemaSolution = (blocks: ContentBlock[] | undefined): SchemaTableRef[] | null => {
  const block = blocks?.find((b) => schemaBlock(b) && Boolean(b.data?.schema?.length));
  return block ? block.data!.schema! : null;
};

/**
 * Балл схемы: 10 × (поля в своей таблице + верные ссылки) / (поля эталона + ссылки эталона),
 * с округлением вниз; минус 2 за каждое лишнее поле и минус 1 за ссылку, которой нет в эталоне.
 * Поля сравниваются по имени: одноимённые куски (id разных таблиц) взаимозаменяемы.
 */
export const scoreSchema = (schema: SchemaTableRef[], pieces: ConstructorPiece[], placed: PlacedField[]): SchemaScore => {
  const textOf = new Map(pieces.map((p) => [p.id, p.text]));
  const expected = new Map(schema.map((t) => [t.name, new Map(t.fields.map((f) => [f.name, f.ref]))]));
  const known = new Set(schema.flatMap((t) => t.fields.map((f) => f.name)));
  const filled = new Set<string>();

  let fieldsOk = 0;
  let refsOk = 0;
  let extra = 0;
  let wrongRefs = 0;
  const marks = placed.map((p): FieldMark => {
    const name = textOf.get(p.id) ?? '';
    if (!known.has(name)) {
      extra++;
      return { place: 'extra' };
    }
    const table = expected.get(p.table);
    const key = `${p.table}.${name}`;
    // второе одноимённое поле в той же таблице на место не встаёт
    if (!table?.has(name) || filled.has(key)) return { place: 'table' };
    filled.add(key);
    fieldsOk++;
    const want = table.get(name);
    if (p.ref && p.ref !== want) {
      wrongRefs++;
      return { place: 'ok', ref: 'wrong' };
    }
    if (!want) return { place: 'ok' };
    if (p.ref) {
      refsOk++;
      return { place: 'ok', ref: 'ok' };
    }
    return { place: 'ok', ref: 'missing' };
  });

  const all = schema.flatMap((t) => t.fields.map((f) => ({ key: `${t.name}.${f.name}`, ref: f.ref })));
  const totalRefs = all.filter((f) => f.ref).length;
  const total = all.length + totalRefs;
  const base = total ? Math.floor((10 * (fieldsOk + refsOk)) / total) : 0;
  return {
    score: Math.max(0, Math.min(10, base - 2 * extra - wrongRefs)),
    marks,
    missing: all.filter((f) => !filled.has(f.key)).map((f) => f.key),
    fields: { ok: fieldsOk, total: all.length },
    refs: { ok: refsOk, total: totalRefs },
  };
};

/** Положить поле в таблицу (или перенести): ссылка сохраняется, только если таблица та же. */
export const placeField = (placed: PlacedField[], id: string, table: string): PlacedField[] => {
  const current = placed.find((p) => p.id === id);
  if (current?.table === table) return placed;
  return [...placed.filter((p) => p.id !== id), { id, table }];
};

/** Убрать поле из схемы обратно к остальным. */
export const unplaceField = (placed: PlacedField[], id: string): PlacedField[] => placed.filter((p) => p.id !== id);

/** Отметить, на какую таблицу ссылается поле (undefined — не внешний ключ). */
export const setFieldRef = (placed: PlacedField[], id: string, ref: string | undefined): PlacedField[] =>
  placed.map((p) => (p.id !== id ? p : ref ? { ...p, ref } : { id: p.id, table: p.table }));
