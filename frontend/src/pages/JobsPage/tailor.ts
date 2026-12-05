import type { TailorEdit } from '../../types/jobs';

/**
 * Текст резюме с принятыми правками — порт ``analysis.apply_edits`` с сервера, чтобы
 * предпросмотр менялся сразу при выборе галочек.
 */
export const applyEdits = (resumeText: string, edits: TailorEdit[]): string => {
  const original = (resumeText || '').split('\n');
  const rows: string[] = [];
  original.forEach((line, i) => {
    const inserted = edits.filter((e) => e.highlight && e.at === i);
    if (inserted.length)
      rows.push('', inserted[0].section ?? '', ...inserted.map((e) => e.after), '');
    const replacement = edits.find((e) => !e.highlight && e.at === i);
    if (!replacement) rows.push(line);
    else if (replacement.after) rows.push(replacement.after);
  });
  const trailing = edits.filter((e) => e.highlight && e.at === original.length);
  if (trailing.length) rows.push('', trailing[0].section ?? '', ...trailing.map((e) => e.after));
  return rows.join('\n');
};
