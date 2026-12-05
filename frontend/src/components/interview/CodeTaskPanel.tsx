import { useState } from 'react';
import { Box, Button, Stack, Typography } from '@mui/material';
import { FlagOutlined as FlagIcon, VisibilityOffOutlined as VisibilityOffIcon, VisibilityOutlined as VisibilityIcon } from '@mui/icons-material';
import { useSetMastery } from '../../queries/progress';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { bitSay } from '../ui/bitVoice';
import { levelFromScore } from '../ui/masteryLevels';
import { radius, useTokens } from '../../theme/tokens';
import type { AIReviewStatus, ContentBlock } from '../../types';
import { CodeRunner } from '../practice/CodeRunner';
import { codeReviewContext, sqlContract, taskLang, testsScore, type PracticeTask, type RunOutcome } from '../practice/task';
import { AnswerPanel, ReferenceAnswer, RevealedAlert } from './AnswerPanel';
import { codeLine, combinedLine, revealLine } from './bitInterview';
import { PartHeading } from './constructor/BuildPanel';
import { ScoreBadge } from './ScoreBadge';
import { scoreLabel } from './score';
import { LEVEL_TO_SELF, type QuestionResult, scoreOf, textScoreOf } from './session';

interface CodeTaskPanelProps {
  questionId: string;
  task: PracticeTask;
  result: QuestionResult | undefined;
  onChange: (patch: Partial<QuestionResult>) => void;
  answerBlocks: ContentBlock[] | undefined;
  answersLoading: boolean;
  answersFailed: boolean;
  ai?: AIReviewStatus;
  aiPending?: boolean;
}

/**
 * Задача с кодом в собеседовании: функция на тестах и объяснение подхода.
 * «Запустить» гоняет примеры сколько угодно, «Сдать код» один раз фиксирует балл тестов;
 * объяснение оценивает ИИ (или самооценка), итог — среднее двух баллов с округлением вниз.
 * Эталон до оценки обеих частей — «Не прошёл», как и в остальных вопросах.
 */
export const CodeTaskPanel = ({ questionId, task, result, onChange, answerBlocks, answersLoading, answersFailed, ai, aiPending = false }: CodeTaskPanelProps) => {
  const { c } = useTokens();
  const setMastery = useSetMastery();
  const [showReference, setShowReference] = useState(false);
  const [confirmReveal, setConfirmReveal] = useState(false);

  const code = result?.code?.code ?? task.starter;
  const submitted = result?.code?.score !== undefined;
  const revealed = Boolean(result?.revealed);
  const final = scoreOf({ answer: '', ...result, withText: true });
  const referenceFree = final !== undefined || revealed;

  /** Правка результата; итоговый уровень пересчитывается, когда оценены обе части. */
  const update = (patch: Partial<QuestionResult>) => {
    const prev: QuestionResult = { answer: '', ...result, withText: true };
    const next: QuestionResult = { ...prev, ...patch };
    const before = prev.revealed ? undefined : scoreOf(prev);
    const after = next.revealed ? undefined : scoreOf(next);
    if (after !== undefined) {
      const level = levelFromScore(after);
      onChange({ withText: true, ...patch, self: LEVEL_TO_SELF[level] });
      if (after !== before) {
        setMastery.mutate({ id: questionId, level });
        const line = combinedLine(after, next.code!.score!, textScoreOf(next)!, 'code');
        bitSay(line.text, line.tone);
      }
    } else if (before !== undefined) {
      onChange({ withText: true, ...patch, self: undefined });
      setMastery.mutate({ id: questionId, level: null });
    } else {
      onChange({ withText: true, ...patch });
    }
  };

  const setCode = (next: string) => update({ code: { ...result?.code, code: next } });

  const submit = (outcome: RunOutcome) => {
    if (submitted || revealed) return;
    const score = outcome.loadError ? 0 : testsScore(outcome.passed, outcome.total);
    const line = codeLine(score, outcome.loadError ? 0 : outcome.passed, outcome.total);
    bitSay(line.text, line.tone, outcome.passed === outcome.total ? { move: 'hop' } : undefined);
    update({ code: { code, score, outcome } });
  };

  const reveal = () => {
    setConfirmReveal(false);
    setShowReference(true);
    onChange({ withText: true, revealed: true, self: 'missed' });
    setMastery.mutate({ id: questionId, level: 'failed' });
    const line = revealLine();
    bitSay(line.text, line.tone, { move: 'shake' });
  };

  /** Текстовая часть: её самооценка хранится отдельно от итогового уровня. */
  const textResult: QuestionResult = { answer: '', ...result, self: result?.textSelf };
  const onTextChange = (patch: Partial<QuestionResult>) => {
    const { self, ...rest } = patch;
    update('self' in patch ? { ...rest, textSelf: self } : rest);
  };

  const outcome = result?.code?.outcome;
  const testsSummary = outcome ? (outcome.loadError ? 'код не выполнился' : `тесты ${outcome.passed} из ${outcome.total}`) : '';
  const textScore = textScoreOf(result);

  const referenceButton = (
    <Button
      variant={referenceFree ? 'outlined' : 'text'}
      color={referenceFree ? 'primary' : 'inherit'}
      onClick={() => (referenceFree ? setShowReference((v) => !v) : setConfirmReveal(true))}
      startIcon={showReference ? <VisibilityOffIcon /> : referenceFree ? <VisibilityIcon /> : <FlagIcon />}
      aria-expanded={showReference}
      sx={referenceFree ? undefined : { color: c.textMuted }}
    >
      {showReference ? 'Скрыть эталон' : referenceFree ? 'Показать эталон' : 'Подсмотреть эталон'}
    </Button>
  );

  return (
    <Box>
      <PartHeading n={1} title={task.lang === 'sql' ? 'Запрос' : 'Код'}>
        {task.lang === 'sql' ? `Напишите SQL-запрос — его проверят ${task.cases.length} наборов данных` : `Напишите функцию ${task.entry} — её проверят ${task.cases.length} тестов`}
      </PartHeading>
      {task.lang === 'sql' && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: -1.5, mb: 2 }}>
          {sqlContract(task)}
        </Typography>
      )}
      <CodeRunner
        variant="interview"
        task={task}
        code={code}
        onCodeChange={setCode}
        onChecked={submit}
        submitted={submitted}
        disabled={revealed}
        initialOutcome={outcome ?? null}
      />
      {submitted && (
        <Stack direction="row" spacing={1} alignItems="center" role="status" aria-label="Результат кода" sx={{ mt: 2 }}>
          <ScoreBadge score={result!.code!.score!} size="sm" />
          <Typography variant="body2" color="text.secondary">
            Код сдан: {testsSummary}. Балл зафиксирован — код можно дальше запускать на примерах.
          </Typography>
        </Stack>
      )}

      <Box sx={{ mt: 4 }}>
        <PartHeading n={2} title="Объяснение">
          {task.lang === 'sql'
            ? 'Объясните запрос: почему он верный, как ведёт себя с NULL, дубликатами и пустыми таблицами, какой индекс ему поможет'
            : 'Объясните подход: почему он верный, сложность по времени и памяти, какие краевые случаи учли'}
        </PartHeading>
        <AnswerPanel
          part
          label="Ваше объяснение"
          placeholder={
            task.lang === 'sql'
              ? 'Как интервьюеру: идея запроса, почему работает, NULL и дубликаты, план и индексы'
              : 'Как интервьюеру: идея решения, почему работает, O(…) по времени и памяти, краевые случаи'
          }
          questionId={questionId}
          result={textResult}
          onChange={onTextChange}
          ai={ai}
          aiPending={aiPending}
          answerBlocks={answerBlocks}
          answersLoading={answersLoading}
          answersFailed={answersFailed}
          reviewContext={codeReviewContext(result?.code?.code, outcome, taskLang(task))}
        />
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mt: 2.5 }} alignItems={{ sm: 'center' }}>
          {referenceButton}
          {!referenceFree && (
            <Typography variant="caption" color="text.secondary">
              Без штрафа эталон откроется, когда оценены обе части
            </Typography>
          )}
        </Stack>
      </Box>

      {revealed && final === undefined && <RevealedAlert />}

      {final !== undefined && !revealed && (
        <Box
          role="region"
          aria-label="Итог по вопросу"
          sx={{ mt: 2.5, p: { xs: 2, sm: 2.5 }, border: `1px solid ${c.border}`, borderRadius: `${radius.lg}px`, backgroundColor: c.surface2 }}
        >
          <Stack direction="row" spacing={1.5} alignItems="center">
            <ScoreBadge score={final} />
            <Box sx={{ minWidth: 0 }}>
              <Typography sx={{ fontWeight: 650 }}>Итог: {scoreLabel(final).toLowerCase()}</Typography>
              <Typography variant="caption" color="text.secondary">
                Тесты {result?.code?.score}/10 · объяснение {textScore}/10
                {result?.review ? '' : ' (своя оценка)'} · итог — среднее с округлением вниз
              </Typography>
            </Box>
          </Stack>
        </Box>
      )}

      {showReference && <ReferenceAnswer blocks={answerBlocks} loading={answersLoading} failed={answersFailed} />}

      <ConfirmDialog
        open={confirmReveal}
        title="Подсмотреть эталон?"
        description="Вопрос сразу засчитается как «Не прошёл»: сдать код и проверить объяснение будет нельзя. На настоящем собеседовании подсказки не будет."
        confirmText="Подсмотреть"
        cancelText="Ещё подумаю"
        danger
        onConfirm={reveal}
        onClose={() => setConfirmReveal(false)}
      />
    </Box>
  );
};
