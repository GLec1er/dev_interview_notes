import { useState } from 'react';
import { Alert, Box, Button, Stack, Typography } from '@mui/material';
import {
  FactCheckOutlined as SubmitIcon,
  FlagOutlined as FlagIcon,
  VisibilityOffOutlined as VisibilityOffIcon,
  VisibilityOutlined as VisibilityIcon,
} from '@mui/icons-material';
import { useSetMastery } from '../../../queries/progress';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { bitSay } from '../../ui/bitVoice';
import { levelFromScore } from '../../ui/masteryLevels';
import { radius, useTokens } from '../../../theme/tokens';
import type { ContentBlock } from '../../../types';
import { ReferenceAnswer, RevealedAlert } from '../AnswerPanel';
import { buildLine, revealLine } from '../bitInterview';
import { ScoreBadge } from '../ScoreBadge';
import { scoreLabel } from '../score';
import { LEVEL_TO_SELF, type QuestionResult } from '../session';
import { SequenceBuilder } from './SequenceBuilder';
import { findSequenceSolution, scoreSequence, type PlacedStep, type SequenceTask } from './sequence';

interface BuildPanelProps {
  questionId: string;
  task: SequenceTask;
  result: QuestionResult | undefined;
  onChange: (patch: Partial<QuestionResult>) => void;
  answerBlocks: ContentBlock[] | undefined;
  answersLoading: boolean;
  answersFailed: boolean;
}

/**
 * Ответ-конструктор: кандидат собирает алгоритм из блоков, балл считается по эталону без ИИ.
 * Первая сдача фиксирует оценку; эталон до сдачи, как и в текстовом ответе, — «Не прошёл».
 */
export const BuildPanel = ({ questionId, task, result, onChange, answerBlocks, answersLoading, answersFailed }: BuildPanelProps) => {
  const { c } = useTokens();
  const setMastery = useSetMastery();
  const [showReference, setShowReference] = useState(false);
  const [confirmReveal, setConfirmReveal] = useState(false);

  const build = result?.build;
  const order = build?.order ?? [];
  const submitted = build?.score !== undefined;
  const revealed = Boolean(result?.revealed);
  const solution = findSequenceSolution(answerBlocks);
  const referenceFree = submitted || revealed;
  const canSubmit = !submitted && !revealed && order.length > 0 && Boolean(solution);

  const setOrder = (next: PlacedStep[]) => onChange({ build: { order: next } });

  const submit = () => {
    if (!solution) return;
    const { score, marks, missing } = scoreSequence(solution, order);
    const level = levelFromScore(score);
    onChange({ build: { order, score, marks, missing }, self: LEVEL_TO_SELF[level] });
    setMastery.mutate({ id: questionId, level });
    const line = buildLine(score);
    bitSay(line.text, line.tone);
  };

  const reveal = () => {
    setConfirmReveal(false);
    setShowReference(true);
    onChange({ revealed: true, self: 'missed' });
    setMastery.mutate({ id: questionId, level: 'failed' });
    const line = revealLine();
    bitSay(line.text, line.tone, { move: 'shake' });
  };

  const placedCount = build?.marks?.filter((m) => m === 'ok').length ?? 0;
  const extraCount = build?.marks?.filter((m) => m === 'extra').length ?? 0;

  return (
    <Box>
      <Typography variant="body1" sx={{ mb: 2, fontWeight: 600, overflowWrap: 'anywhere' }}>
        {task.prompt}
      </Typography>

      <SequenceBuilder
        pieces={task.pieces}
        order={order}
        onChange={setOrder}
        marks={submitted ? build?.marks : undefined}
        missing={submitted ? build?.missing : undefined}
        disabled={revealed}
      />

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mt: 2 }} alignItems={{ sm: 'center' }}>
        {!submitted && (
          <Button
            variant="contained"
            onClick={submit}
            disabled={!canSubmit}
            startIcon={<SubmitIcon />}
            sx={{ bgcolor: c.accent, color: c.onAccent, '&:hover': { bgcolor: c.accentHover } }}
          >
            Сдать сборку
          </Button>
        )}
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
        {!submitted && !revealed && (
          <Typography variant="caption" color="text.secondary" sx={{ ml: { sm: 'auto' } }}>
            Оценка — по первой сдаче, проверка без ИИ
          </Typography>
        )}
      </Stack>

      {!solution && !answersLoading && (
        <Alert severity="warning" sx={{ mt: 2 }}>
          {answersFailed ? 'Не удалось загрузить эталон для проверки. Обновите страницу.' : 'У задания нет эталона — сдать сборку нельзя.'}
        </Alert>
      )}
      {revealed && !submitted && <RevealedAlert />}

      {submitted && build?.score !== undefined && (
        <Box
          role="region"
          aria-label="Результат сборки"
          sx={{ mt: 2.5, p: { xs: 2, sm: 2.5 }, border: `1px solid ${c.border}`, borderRadius: `${radius.lg}px`, backgroundColor: c.surface2 }}
        >
          <Stack direction="row" spacing={1.5} alignItems="center">
            <ScoreBadge score={build.score} />
            <Box sx={{ minWidth: 0 }}>
              <Typography sx={{ fontWeight: 650 }}>{scoreLabel(build.score)}</Typography>
              <Typography variant="caption" color="text.secondary">
                На месте {placedCount} из {solution?.length ?? order.length}
                {extraCount ? ` · лишних блоков: ${extraCount}` : ''}
                {build.missing?.length ? ` · пропущено: ${build.missing.length}` : ''}
              </Typography>
            </Box>
          </Stack>
        </Box>
      )}

      {showReference && <ReferenceAnswer blocks={answerBlocks} loading={answersLoading} failed={answersFailed} />}

      <ConfirmDialog
        open={confirmReveal}
        title="Подсмотреть эталон?"
        description="Вопрос сразу засчитается как «Не прошёл», а сдать сборку будет нельзя. На настоящем собеседовании подсказки не будет."
        confirmText="Подсмотреть"
        cancelText="Ещё подумаю"
        danger
        onConfirm={reveal}
        onClose={() => setConfirmReveal(false)}
      />
    </Box>
  );
};
