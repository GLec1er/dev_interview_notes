import { PostgreSQL, sql } from '@codemirror/lang-sql';

/** Грамматика SQL (диалект PostgreSQL) для редактора: отдельный чанк, только для SQL-задач. */
export default sql({ dialect: PostgreSQL, upperCaseKeywords: true });
