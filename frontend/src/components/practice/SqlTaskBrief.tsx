import { useEffect, useState } from 'react';
import { Box, ButtonBase, Skeleton, Typography } from '@mui/material';
import { ExpandLess as ExpandLessIcon, ExpandMore as ExpandMoreIcon } from '@mui/icons-material';
import { fonts, radius, useTokens } from '../../theme/tokens';
import type { WorkerRunner } from './runner';
import type { SqlTable } from './sqlHarness';
import { casesFor, type SqlTask } from './task';
import { SqlTableView } from './SqlTableView';

const ExampleData = ({ task, setup, runner }: { task: SqlTask; setup?: string; runner: WorkerRunner }) => {
  const [tables, setTables] = useState<SqlTable[] | null>(null);
  useEffect(() => {
    let alive = true;
    runner.preview(task.schema, setup).then((t) => alive && setTables(t));
    return () => {
      alive = false;
    };
  }, [runner, task.schema, setup]);
  if (tables === null) return <Skeleton variant="rounded" height={72} sx={{ mt: 0.5 }} aria-label="Загружаем данные примера" />;
  // база не поднялась: показываем сами INSERT — данные всё равно видны
  if (tables.length === 0) {
    return setup ? (
      <Box component="pre" sx={{ m: 0, mt: 0.5, p: 1.25, fontFamily: fonts.mono, fontSize: '0.8125rem', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', bgcolor: 'transparent' }}>
        {setup}
      </Box>
    ) : null;
  }
  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5 }}>
      {tables.map((t) => (
        <Box key={t.name} sx={{ minWidth: 0, maxWidth: '100%' }}>
          <SqlTableView caption={t.name} columns={t.columns} rows={t.rows} total={t.total} />
        </Box>
      ))}
    </Box>
  );
};

/** SQL-задача над редактором: схема (свёрнута), данные примера и ожидаемый результат. */
export const SqlTaskBrief = ({ task, runner }: { task: SqlTask; runner: WorkerRunner }) => {
  const { c } = useTokens();
  const [schemaOpen, setSchemaOpen] = useState(false);
  const examples = casesFor(task, 'examples');
  return (
    <Box sx={{ mb: 1.5 }}>
      <ButtonBase
        onClick={() => setSchemaOpen((v) => !v)}
        aria-expanded={schemaOpen}
        sx={{ gap: 0.5, py: 0.25, borderRadius: `${radius.sm}px`, color: c.textMuted, typography: 'caption', fontWeight: 600 }}
      >
        Схема базы
        {schemaOpen ? <ExpandLessIcon fontSize="small" /> : <ExpandMoreIcon fontSize="small" />}
      </ButtonBase>
      {schemaOpen && (
        <Box
          component="pre"
          sx={{ m: 0, mt: 0.5, p: 1.25, fontFamily: fonts.mono, fontSize: '0.8125rem', lineHeight: 1.55, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', bgcolor: c.codeBg, border: `1px solid ${c.border}`, borderRadius: `${radius.sm}px`, color: c.text }}
        >
          {task.schema}
        </Box>
      )}
      {examples.map((ex) => (
        <Box key={ex.index} sx={{ mt: 1.25 }}>
          <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
            {examples.length > 1 ? `Пример ${ex.index + 1}: данные` : 'Пример: данные'}
          </Typography>
          <ExampleData task={task} setup={ex.setup} runner={runner} />
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1, fontWeight: 600 }}>
            Ожидаемый результат
          </Typography>
          <SqlTableView columns={task.columns} rows={ex.expected} label="Ожидаемый результат примера" />
        </Box>
      ))}
    </Box>
  );
};
