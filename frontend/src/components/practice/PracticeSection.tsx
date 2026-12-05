import { useState } from 'react';
import { Alert, Box, Button, Typography } from '@mui/material';
import { CodeRounded as CodeIcon } from '@mui/icons-material';
import { radius, useTokens } from '../../theme/tokens';
import { CodeRunner } from './CodeRunner';
import { loadCode, saveCode, sqlContract, type PracticeTask, type RunOutcome } from './task';

interface PracticeSectionProps {
  task: PracticeTask;
  /** Ключ сохранённого кода (slug вопроса). */
  slug: string;
  /** Все тесты пройдены, а вопрос ещё не отмечен «Прошёл»: предложить отметку. */
  canMarkPassed?: boolean;
  onMarkPassed?: () => void;
}

/**
 * Задача с запуском кода на странице вопроса. До клика — карточка без тяжёлых загрузок;
 * по «Решить в редакторе» грузятся редактор и Python. Если код уже писали, редактор открыт сразу.
 */
export const PracticeSection = ({ task, slug, canMarkPassed = false, onMarkPassed }: PracticeSectionProps) => {
  const { c } = useTokens();
  const [saved] = useState(() => loadCode(slug));
  const [open, setOpen] = useState(saved !== null);
  const [code, setCode] = useState(saved ?? task.starter);
  const [solved, setSolved] = useState(false);

  const change = (next: string) => {
    setCode(next);
    saveCode(slug, next === task.starter ? null : next);
  };

  const onChecked = (outcome: RunOutcome) => setSolved(!outcome.loadError && outcome.passed === outcome.total);

  return (
    <Box
      component="section"
      aria-label="Решение в редакторе"
      sx={{ mt: { xs: 2.5, md: 3 }, p: { xs: 2, md: 2.5 }, border: `1px solid ${open ? c.border : c.accentBorder}`, borderRadius: `${radius.xl}px`, bgcolor: open ? c.surface : c.accentSoft }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap', mb: open ? 2 : 0 }}>
        <CodeIcon sx={{ color: c.accent }} aria-hidden />
        <Box sx={{ flex: '1 1 220px', minWidth: 0 }}>
          <Typography component="h2" sx={{ fontWeight: 650 }}>
            Решите задачу в редакторе
          </Typography>
          <Typography variant="body2" sx={{ color: c.textMuted }}>
            {task.lang === 'sql' ? (
              <>PostgreSQL прямо в браузере: напишите запрос и проверьте его на {task.cases.length} наборах данных.</>
            ) : (
              <>
                Python прямо в браузере: напишите функцию <Box component="code" sx={{ fontSize: '0.85em' }}>{task.entry}</Box> и проверьте её на {task.cases.length} тестах.
              </>
            )}
          </Typography>
          {task.lang === 'sql' && (
            <Typography variant="caption" sx={{ display: 'block', mt: 0.25, color: c.textSubtle }}>
              {sqlContract(task)}
            </Typography>
          )}
        </Box>
        {!open && (
          <Button variant="contained" onClick={() => setOpen(true)} sx={{ bgcolor: c.accent, color: c.onAccent, '&:hover': { bgcolor: c.accentHover } }}>
            Решить в редакторе
          </Button>
        )}
      </Box>
      {open && <CodeRunner task={task} code={code} onCodeChange={change} onChecked={onChecked} />}
      {open && solved && (
        <Alert
          severity="success"
          sx={{ mt: 2 }}
          action={
            canMarkPassed && onMarkPassed ? (
              <Button color="inherit" size="small" onClick={onMarkPassed}>
                Отметить «Прошёл»
              </Button>
            ) : undefined
          }
        >
          Все тесты пройдены. Сверьтесь с разбором: совпадает ли сложность и учтены ли краевые случаи.
        </Alert>
      )}
    </Box>
  );
};
