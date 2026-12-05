import { Box, Typography } from '@mui/material';
import { fonts, radius, useTokens } from '../../theme/tokens';
import type { SqlCell } from '../../types';
import { sqlCellText } from './task';

interface SqlTableViewProps {
  columns: string[];
  rows: (SqlCell | undefined)[][];
  /** Сколько строк всего, если показаны не все. */
  total?: number;
  /** Номера строк, которые подсветить как несовпавшие. */
  marked?: number[];
  caption?: string;
  /** Подпись для чтения с экрана, если caption не показываем. */
  label?: string;
}

/** Таблица результата SQL-запроса или данных теста: моноширинно, с прокруткой. */
export const SqlTableView = ({ columns, rows, total, marked = [], caption, label }: SqlTableViewProps) => {
  const { c } = useTokens();
  const bad = new Set(marked);
  const cell = { px: 1.25, py: 0.5, borderBottom: `1px solid ${c.border}`, textAlign: 'left' as const, whiteSpace: 'pre' as const, verticalAlign: 'top' as const };
  return (
    <Box sx={{ mt: 0.5 }}>
      {caption && (
        <Typography variant="caption" sx={{ display: 'block', fontFamily: fonts.mono, color: c.textMuted, mb: 0.25 }}>
          {caption}
        </Typography>
      )}
      <Box sx={{ maxHeight: 280, overflow: 'auto', border: `1px solid ${c.border}`, borderRadius: `${radius.sm}px`, bgcolor: c.codeBg }}>
        <Box component="table" aria-label={label ?? caption} sx={{ borderCollapse: 'collapse', fontFamily: fonts.mono, fontSize: '0.8125rem', lineHeight: 1.5, minWidth: '100%' }}>
          <thead>
            <tr>
              {columns.map((name, i) => (
                <Box component="th" key={i} scope="col" sx={{ ...cell, color: c.textMuted, fontWeight: 600, position: 'sticky', top: 0, bgcolor: c.codeBg }}>
                  {name}
                </Box>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <Box component="td" colSpan={Math.max(columns.length, 1)} sx={{ ...cell, color: c.textSubtle, fontStyle: 'italic', borderBottom: 'none' }}>
                  нет строк
                </Box>
              </tr>
            ) : (
              rows.map((row, r) => (
                <Box component="tr" key={r} aria-invalid={bad.has(r) || undefined} sx={bad.has(r) ? { bgcolor: c.dangerSoft, boxShadow: `inset 3px 0 0 ${c.danger}` } : undefined}>
                  {row.map((value, i) => (
                    <Box component="td" key={i} sx={{ ...cell, color: value === null || value === undefined ? c.textSubtle : c.text, fontStyle: value === null || value === undefined ? 'italic' : undefined }}>
                      {sqlCellText(value)}
                    </Box>
                  ))}
                </Box>
              ))
            )}
          </tbody>
        </Box>
      </Box>
      {total !== undefined && total > rows.length && (
        <Typography variant="caption" color="text.secondary">
          Показано {rows.length} из {total} строк
        </Typography>
      )}
    </Box>
  );
};
