import type { ContentBlock } from '../../../types';
import { findSchemaTask, type SchemaTask } from './schema';
import { findSequenceTask, type SequenceTask } from './sequence';

/** Задание-конструктор любого вида: алгоритм из шагов или схема БД. */
export type ConstructorTask = ({ kind: 'sequence' } & SequenceTask) | ({ kind: 'schema' } & SchemaTask);

export const findConstructorTask = (blocks: ContentBlock[] | undefined): ConstructorTask | null => {
  const sequence = findSequenceTask(blocks);
  if (sequence) return { kind: 'sequence', ...sequence };
  const schema = findSchemaTask(blocks);
  return schema ? { kind: 'schema', ...schema } : null;
};
