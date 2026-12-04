import { describe, expect, it } from 'vitest';
import type { ContentBlock, ConstructorPiece, SchemaTableRef } from '../../../types';
import { findSchemaSolution, findSchemaTask, placeField, scoreSchema, setFieldRef, unplaceField, type PlacedField } from './schema';
import { findConstructorTask } from './task';

/** customers(id, city) · orders(id, customer_id → customers): 4 поля и 1 ключ, всего 5 баллов-единиц. */
const schema: SchemaTableRef[] = [
  { name: 'customers', fields: [{ name: 'id' }, { name: 'city' }] },
  { name: 'orders', fields: [{ name: 'id' }, { name: 'customer_id', ref: 'customers' }] },
];
const pieces: ConstructorPiece[] = [
  { id: 'c1', text: 'id' },
  { id: 'o1', text: 'id' },
  { id: 'ct', text: 'city' },
  { id: 'fk', text: 'customer_id' },
  { id: 'x', text: 'customer_city' },
];
const exact: PlacedField[] = [
  { id: 'c1', table: 'customers' },
  { id: 'ct', table: 'customers' },
  { id: 'o1', table: 'orders' },
  { id: 'fk', table: 'orders', ref: 'customers' },
];

describe('scoreSchema', () => {
  it('gives 10 for the reference schema, same-named pieces are interchangeable', () => {
    const r = scoreSchema(schema, pieces, exact);
    expect(r.score).toBe(10);
    expect(r.marks.map((m) => m.place)).toEqual(['ok', 'ok', 'ok', 'ok']);
    expect(r.marks[3].ref).toBe('ok');
    // id из customers в orders и наоборот — то же самое
    const swapped = exact.map((f) => (f.id === 'c1' ? { ...f, table: 'orders' } : f.id === 'o1' ? { ...f, table: 'customers' } : f));
    expect(scoreSchema(schema, pieces, swapped).score).toBe(10);
  });

  it('a missing foreign key costs its share, a wrong one also a point', () => {
    const noRef = setFieldRef(exact, 'fk', undefined);
    const r = scoreSchema(schema, pieces, noRef);
    expect(r.score).toBe(8); // 4 из 5
    expect(r.marks[3]).toEqual({ place: 'ok', ref: 'missing' });

    const wrongTarget = setFieldRef(exact, 'fk', 'orders');
    expect(scoreSchema(schema, pieces, wrongTarget).score).toBe(7); // 4 из 5 и минус 1
    const extraRef = setFieldRef(exact, 'ct', 'orders');
    expect(scoreSchema(schema, pieces, extraRef).marks[1]).toEqual({ place: 'ok', ref: 'wrong' });
    expect(scoreSchema(schema, pieces, extraRef).score).toBe(9);
  });

  it('a field in the wrong table is not counted, a distractor costs two points', () => {
    const misplaced = placeField(exact, 'ct', 'orders');
    const r = scoreSchema(schema, pieces, misplaced);
    expect(r.score).toBe(8); // 4 из 5
    expect(r.missing).toEqual(['customers.city']);
    expect(r.marks.find((_, i) => misplaced[i].id === 'ct')?.place).toBe('table');

    const withExtra = placeField(exact, 'x', 'orders');
    const e = scoreSchema(schema, pieces, withExtra);
    expect(e.score).toBe(8);
    expect(e.marks[4]).toEqual({ place: 'extra' });
  });

  it('two same-named fields in one table count once; empty attempt scores zero', () => {
    const doubled = placeField(exact, 'o1', 'customers');
    const r = scoreSchema(schema, pieces, doubled);
    expect(r.marks.filter((m) => m.place === 'table')).toHaveLength(1);
    expect(r.missing).toEqual(['orders.id']);
    expect(scoreSchema(schema, pieces, []).score).toBe(0);
    expect(scoreSchema(schema, pieces, [{ id: 'x', table: 'orders' }]).score).toBe(0);
  });
});

describe('editing helpers', () => {
  it('moves a field between tables and drops its key only when the table changes', () => {
    expect(placeField(exact, 'fk', 'orders')).toBe(exact);
    expect(placeField(exact, 'fk', 'customers').at(-1)).toEqual({ id: 'fk', table: 'customers' });
    expect(unplaceField(exact, 'fk')).toHaveLength(3);
    expect(setFieldRef(exact, 'fk', undefined)[3]).toEqual({ id: 'fk', table: 'orders' });
  });
});

describe('content blocks', () => {
  const question: ContentBlock[] = [
    { type: 'paragraph', data: { text: 'Условие' } },
    { type: 'constructor', data: { kind: 'schema', mode: 'with_text', text_prompt: 'Объясните', prompt: 'Разложите', tables: ['customers', 'orders'], pieces } },
  ];

  it('finds the schema task and the reference schema', () => {
    expect(findSchemaTask(question)).toEqual({ prompt: 'Разложите', tables: ['customers', 'orders'], pieces, mode: 'with_text', textPrompt: 'Объясните' });
    expect(findConstructorTask(question)?.kind).toBe('schema');
    expect(findSchemaTask([{ type: 'constructor', data: { kind: 'schema', pieces } }])).toBeNull();
    expect(findSchemaSolution([{ type: 'constructor', data: { kind: 'schema', schema } }])).toBe(schema);
    expect(findSchemaSolution(question)).toBeNull();
  });
});
