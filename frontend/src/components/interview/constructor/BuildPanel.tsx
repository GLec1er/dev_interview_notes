import { type ReactNode, useState } from 'react';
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
import type { AIReviewStatus, ContentBlock } from '../../../types';
import { AnswerPanel, ReferenceAnswer, RevealedAlert } from '../AnswerPanel';
import { buildLine, combinedLine, revealLine } from '../bitInterview';
import { ScoreBadge } from '../ScoreBadge';
import { scoreLabel } from '../score';
import { LEVEL_TO_SELF, type QuestionResult, scoreOf, textScoreOf } from '../session';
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
  /** Статус ИИ-проверки: нужен текстовой части в режиме with_text. */
  ai?: AIReviewStatus;
  aiPending?: boolean;
}

const PartHeading = ({ n, title, children }: { n: number; title: string; children: ReactNode }) => {
  const { c } = useTokens();
  return (
    <Box sx={{ mb: 2 }}>
      <Typography variant="overline" component="h2" sx={{ display: 'block', color: c.accent, lineHeight: 1.6 }}>
        Часть {n} · {title}
      </Typography>
      <Typography variant="body1" sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>
        {children}
      </Typography>
    </Box>
  );
};

/**
 * Ответ-конструктор: кандидат собирает алгоритм из блоков, балл считается по эталону без ИИ.
 * Первая сдача фиксирует оценку; эталон до сдачи, как и в текстовом ответе, — «Не прошёл».
 * В режиме with_text рядом со сборкой — текстовый ответ на ИИ-проверке, итог — среднее двух баллов.
 */
export const BuildPanel = ({ questionId, task, result, onChange, answerBlocks, answersLoading, answersFailed, ai, aiPending = false }: BuildPanelProps) => {
  const { c } = useTokens();
  const setMastery = useSetMastery();
  const [showReference, setShowReference] = useState(false);
  const [confirmReveal, setConfirmReveal] = useState(false);

  const withText = task.mode === 'with_text';
  const build = result?.build;
  const order = build?.order ?? [];
  const submitted = build?.score !== undefined;
  const revealed = Boolean(result?.revealed);
  const solution = findSequenceSolution(answerBlocks);
  const final = withText ? scoreOf({ answer: '', ...result, withText: true }) : build?.score;
  // с текстом эталон без штрафа — только когда оценены обе части: иначе он подскажет объяснение
  const referenceFree = final !== undefined || revealed;
  const canSubmit = !submitted && !revealed && order.length > 0 && Boolean(solution);

  /** Правка результата; для with_text итоговый уровень пересчитывается, когда оценены обе части. */
  const update = (patch: Partial<QuestionResult>) => {
    if (!withText) {
      onChange(patch);
      return;
    }
    const prev: QuestionResult = { answer: '', ...result, withText: true };
    const next: QuestionResult = { ...prev, ...patch };
    const before = prev.revealed ? undefined : scoreOf(prev);
    const after = next.revealed ? undefined : scoreOf(next);
    if (after !== undefined) {
      const level = levelFromScore(after);
      onChange({ withText: true, ...patch, self: LEVEL_TO_SELF[level] });
      if (after !== before) {
        setMastery.mutate({ id: questionId, level });
        const line = combinedLine(after, next.build!.score!, textScoreOf(next)!);
        bitSay(line.text, line.tone);
      }
    } else if (before !== undefined) {
      // самооценку текста сняли: итога больше нет
      onChange({ withText: true, ...patch, self: undefined });
      setMastery.mutate({ id: questionId, level: null });
    } else {
      onChange({ withText: true, ...patch });
    }
  };

  const setOrder = (next: PlacedStep[]) => update({ build: { order: next } });

  const submit = () => {
    if (!solution) return;
    const { score, marks, missing } = scoreSequence(solution, order);
    const line = buildLine(score);
    bitSay(line.text, line.tone);
    if (withText) {
      update({ build: { order, score, marks, missing } });
      return;
    }
    const level = levelFromScore(score);
    onChange({ build: { order, score, marks, missing }, self: LEVEL_TO_SELF[level] });
    setMastery.mutate({ id: questionId, level });
  };

  const reveal = () => {
    setConfirmReveal(false);
    setShowReference(true);
    onChange({ ...(withText ? { withText: true } : {}), revealed: true, self: 'missed' });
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

  const placedCount = build?.marks?.filter((m) => m === 'ok').length ?? 0;
  const extraCount = build?.marks?.filter((m) => m === 'extra').length ?? 0;
  const buildSummary = `На месте ${placedCount} из ${solution?.length ?? order.length}${extraCount ? ` · лишних блоков: ${extraCount}` : ''}${
    build?.missing?.length ? ` · пропущено: ${build.missing.length}` : ''
  }`;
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
      {withText ? (
        <PartHeading n={1} title="Сборка">
          {task.prompt}
        </PartHeading>
      ) : (
        <Typography variant="body1" sx={{ mb: 2, fontWeight: 600, overflowWrap: 'anywhere' }}>
          {task.prompt}
        </Typography>
      )}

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
        {!withText && referenceButton}
        {!submitted && !revealed && (
          <Typography variant="caption" color="text.secondary" sx={{ ml: { sm: 'auto' } }}>
            Оценка — по первой сдаче, проверка без ИИ
          </Typography>
        )}
        {withText && submitted && build?.score !== undefined && (
          <Stack direction="row" spacing={1} alignItems="center" role="status" aria-label="Результат сборки">
            <ScoreBadge score={build.score} size="sm" />
            <Typography variant="body2" color="text.secondary">
              {buildSummary}
            </Typography>
          </Stack>
        )}
      </Stack>

      {!solution && !answersLoading && (
        <Alert severity="warning" sx={{ mt: 2 }}>
          {answersFailed ? 'Не удалось загрузить эталон для проверки. Обновите страницу.' : 'У задания нет эталона — сдать сборку нельзя.'}
        </Alert>
      )}

      {withText && (
        <Box sx={{ mt: 4 }}>
          <PartHeading n={2} title="Объяснение">
            {task.textPrompt}
          </PartHeading>
          <AnswerPanel
            part
            label="Ваше объяснение"
            placeholder="Объясните своими словами то, что спрошено выше — так, как сказали бы интервьюеру"
            questionId={questionId}
            result={textResult}
            onChange={onTextChange}
            ai={ai}
            aiPending={aiPending}
            answerBlocks={answerBlocks}
            answersLoading={answersLoading}
            answersFailed={answersFailed}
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
      )}

      {revealed && final === undefined && <RevealedAlert />}

      {!withText && submitted && build?.score !== undefined && (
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
                {buildSummary}
              </Typography>
            </Box>
          </Stack>
        </Box>
      )}

      {withText && final !== undefined && !revealed && (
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
                Сборка {build?.score}/10 · объяснение {textScore}/10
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
        description={
          withText
            ? 'Вопрос сразу засчитается как «Не прошёл»: сдать сборку и проверить объяснение будет нельзя. На настоящем собеседовании подсказки не будет.'
            : 'Вопрос сразу засчитается как «Не прошёл», а сдать сборку будет нельзя. На настоящем собеседовании подсказки не будет.'
        }
        confirmText="Подсмотреть"
        cancelText="Ещё подумаю"
        danger
        onConfirm={reveal}
        onClose={() => setConfirmReveal(false)}
      />
    </Box>
  );
};
