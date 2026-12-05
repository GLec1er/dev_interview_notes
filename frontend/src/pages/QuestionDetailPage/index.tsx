import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import { Alert, Box, Button, CircularProgress, Container, FormControlLabel, IconButton, Snackbar, Stack, Switch, Typography, useMediaQuery } from '@mui/material';
import type { Theme } from '@mui/material';
import {
  Add as AddIcon,
  ArrowBack as ArrowBackIcon,
  ArrowForward as ArrowForwardIcon,
  DeleteOutline as DeleteIcon,
  EditOutlined as EditIcon,
  EventRepeatRounded,
  KeyboardArrowUp as ScrollTopIcon,
} from '@mui/icons-material';
import { useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { useAuth } from '../../context/auth-context';
import { keys } from '../../queries/keys';
import { useProgress, useSetMastery, useToggleCompleted, useToggleFavorite } from '../../queries/progress';
import { MasteryIcon } from '../../components/ui/Mastery';
import { MASTERY_LABEL, MASTERY_LEVELS, useMasteryColor } from '../../components/ui/masteryLevels';
import type { MasteryLevel } from '../../types';
import { isUuid, useCategories, useQuestionDetail } from '../../queries/questions';
import { ContentRendererQuestion } from '../../components/ContentRendererQuestion';
import { PracticeSection } from '../../components/practice/PracticeSection';
import { findPracticeTask } from '../../components/practice/task';
import { ConfirmDialog, PageHeader } from '../../components/ui';
import { collectOutline } from '../../components/contentOutline';
import { layout, radius, useTokens, wideFrame } from '../../theme/tokens';
import { AdminMenu } from './AdminMenu';
import { AnswersSection } from './AnswersSection';
import { ANSWER_ANCHOR, QUESTION_ANCHOR, answerAnchorPrefix } from './anchors';
import { useActiveSection, useHotkeys, usePracticeMode } from './hooks';
import { QuestionRail } from './QuestionRail';
import type { RailOutlineItem } from './QuestionRail';
import { ReadingProgress } from './ReadingProgress';
import { TopicNav } from './TopicNav';
import { AnswerDialog, QuestionEditDialog } from './EditDialogs';
import { DesktopActions, MobileActionBar } from './QuestionActions';
import { QuestionHeader } from './QuestionHeader';
import { useQuestionAdmin } from './useQuestionAdmin';
import { bitSay, pickLine } from '../../components/ui/bitVoice';
import { MyQuestionPanel } from '../../components/study/MyQuestionPanel';
import { capLevel, hintsText, MAX_HINTS, withHints } from '../../components/hints/ladder';
import { hintLine } from '../../components/hints/bitHints';
import type { Notify, Severity } from './utils';

/** «11 декабря» — дата следующего повторения. Срок — начало дня по Москве, поэтому и день берём московский. */
const reviewDate = (iso: string) => new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', timeZone: 'Europe/Moscow' });

export const QuestionDetailPage = () => {
  // Параметр маршрута: slug (или id в старых ссылках).
  const { questionId } = useParams<{ questionId: string }>();
  // Новый ключ при переходе к другому вопросу сбрасывает всё локальное состояние страницы.
  return <QuestionDetailView key={questionId} slugOrId={questionId} />;
};

const QuestionDetailView = ({ slugOrId }: { slugOrId?: string }) => {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user, isAuthenticated } = useAuth();
  const { c } = useTokens();
  // Левая колонка с вопросами темы помещается только на широком экране
  const wide = useMediaQuery((theme: Theme) => theme.breakpoints.up('xl'));
  const isAdmin = Boolean(user?.is_admin);

  const detail = useQuestionDetail(slugOrId);
  const question = detail.data ?? null;
  const answers = useMemo(() => question?.answers ?? [], [question]);
  const practiceTask = useMemo(() => findPracticeTask(question?.content), [question]);
  const categories = useCategories({ includeInactive: true }).data ?? [];
  const category = question?.category ?? categories.find((cat) => cat.id === question?.category_id) ?? null;
  const prevSlug = question?.prev_slug ?? question?.prev_id ?? null;
  const nextSlug = question?.next_slug ?? question?.next_id ?? null;
  const error = !detail.isError
    ? null
    : isAxiosError(detail.error) && detail.error.response?.status === 404
      ? 'Вопрос не найден'
      : 'Не удалось загрузить вопрос';

  const progress = useProgress();
  const toggleCompleted = useToggleCompleted();
  const setMastery = useSetMastery();
  const toggleFavorite = useToggleFavorite();
  const level = question ? progress.levelOf(question.id) : null;
  const due = Boolean(question && progress.due.has(question.id));
  const isCompleted = level === 'passed';
  const masteryColor = useMasteryColor();
  const isBookmarked = question ? progress.favorites.has(question.id) : false;

  const [toast, setToast] = useState<{ message: string; severity: Severity } | null>(null);
  const notify = useCallback<Notify>((message, severity = 'success') => setToast({ message, severity }), []);

  const [expandedSolutions, setExpandedSolutions] = useState<number[]>([0]);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const practice = usePracticeMode();
  const [revealed, setRevealed] = useState(false);
  const answerHidden = practice.enabled && !revealed && answers.length > 0;
  const reveal = () => {
    setRevealed(true);
    bitSay(pickLine('reveal', ['Сверяемся! Что совпало, а что упустил?', 'Открыто. Найди одну мысль, которой не было в твоём ответе.']), 'focus');
  };
  // Лестница подсказок перед ответом: только в тренировке, пока ответ скрыт
  const hints = useMemo(() => (practice.enabled ? (question?.hints ?? []) : []), [practice.enabled, question?.hints]);
  const [hintsTaken, setHintsTaken] = useState(0);
  const takeHint = () => {
    if (hintsTaken >= hints.length) return;
    const next = hintsTaken + 1;
    setHintsTaken(next);
    const line = hintLine(next);
    bitSay(line.text, line.tone);
  };

  const outline = useMemo<RailOutlineItem[]>(() => {
    if (!question) return [];
    const items: RailOutlineItem[] = [{ id: QUESTION_ANCHOR, title: 'Условие', depth: 0 }];
    if (answers.length === 0) return items;
    items.push({ id: ANSWER_ANCHOR, title: answers.length > 1 ? 'Ответы' : 'Ответ', depth: 0 });
    if (answerHidden) return items;
    if (answers.length === 1) {
      items.push(...collectOutline(answers[0].content, answerAnchorPrefix(0)).map((item) => ({ ...item, depth: 1 as const })));
    } else {
      items.push(...answers.map((_, i) => ({ id: `${ANSWER_ANCHOR}-${i + 1}`, title: `Решение ${i + 1}`, depth: 1 as const })));
    }
    return items;
  }, [question, answers, answerHidden]);
  const activeSection = useActiveSection(useMemo(() => outline.map((item) => item.id), [outline]));

  const admin = useQuestionAdmin({
    question,
    isAdmin,
    notify,
    onQuestionSaved: (slug) => {
      void qc.invalidateQueries({ queryKey: keys.questions.all });
      // slug мог измениться: старый адрес больше не откроется
      if (slug && slug !== question?.slug) navigate(`/questions/${slug}`, { replace: true });
    },
    onQuestionDeleted: () => {
      navigate('/questions');
      // Открытую карточку не перезапрашиваем (она уже удалена): помечаем устаревшими, перезагрузятся при показе.
      void qc.invalidateQueries({ queryKey: keys.questions.all, refetchType: 'none' });
      void qc.invalidateQueries({ queryKey: keys.stats, refetchType: 'none' });
    },
    onAnswersChanged: () => void qc.invalidateQueries({ queryKey: keys.questions.all }),
  });

  useEffect(() => {
    const handleScroll = () => setShowScrollTop(window.scrollY > 400);
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Старая ссылка по id: заменяем адрес на канонический slug.
  useEffect(() => {
    if (slugOrId && question?.slug && isUuid(slugOrId) && question.slug !== slugOrId) {
      navigate(`/questions/${question.slug}`, { replace: true });
    }
  }, [slugOrId, question?.slug, navigate]);

  const handleSolutionToggle = (index: number) => {
    setExpandedSolutions((prev) => (prev.includes(index) ? prev.filter((i) => i !== index) : [...prev, index]));
  };

  const handleBookmarkToggle = () => {
    if (!question) return;
    const on = !isBookmarked;
    toggleFavorite.mutate(
      { id: question.id, on },
      {
        onSuccess: () => notify(on ? 'Добавлено в избранное' : 'Удалено из избранного'),
        onError: (err) => {
          console.error('Failed to toggle favorite:', err);
          notify('Ошибка при обновлении избранного', 'error');
        },
      },
    );
  };

  const handleSetLevel = (next: MasteryLevel | null) => {
    if (!question) return;
    setMastery.mutate(
      { id: question.id, level: next, hints: hintsTaken },
      {
        onSuccess: (data) =>
          notify(
            data.level
              ? `Отмечено: ${MASTERY_LABEL[data.level]}${hintsTaken ? ` ${withHints(hintsTaken)}` : ''}${data.next_review_at ? ` · повторим ${reviewDate(data.next_review_at)}` : ''}`
              : 'Отметка снята',
          ),
        onError: (err) => {
          console.error('Failed to set mastery:', err);
          notify('Ошибка при обновлении статуса', 'error');
        },
      },
    );
  };

  const handleToggleCompletion = () => {
    if (!question) return;
    // Пора повторить: «D» подтверждает «Прошёл» заново, а не снимает отметку.
    // С подсказками — тоже через оценку: сервер учтёт их и при двух засчитает «Частично».
    if (due || (hintsTaken > 0 && !isCompleted)) return handleSetLevel('passed');
    const on = !isCompleted;
    toggleCompleted.mutate(
      { id: question.id, on },
      {
        onSuccess: () => notify(on ? 'Отмечено: Прошёл' : 'Отметка снята'),
        onError: (err) => {
          console.error('Failed to toggle completion:', err);
          notify('Ошибка при обновлении статуса', 'error');
        },
      },
    );
  };

  const handleShareQuestion = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      notify('Ссылка скопирована в буфер обмена');
    } catch (err) {
      console.error('Failed to copy link:', err);
      notify('Не удалось скопировать ссылку', 'error');
    }
  };

  const goNext = () => nextSlug && navigate(`/questions/${nextSlug}`);
  const handleCompleteAndNext = () => {
    if (question && (due || hintsTaken > 0)) handleSetLevel('passed');
    else if (question && !isCompleted) toggleCompleted.mutate({ id: question.id, on: true });
    goNext();
  };

  useHotkeys(
    {
      KeyN: nextSlug ? goNext : undefined,
      KeyP: prevSlug ? () => navigate(`/questions/${prevSlug}`) : undefined,
      KeyD: question && !(isAuthenticated && !progress.isSuccess) ? handleToggleCompletion : undefined,
      KeyB: question ? handleBookmarkToggle : undefined,
      KeyA: answerHidden ? reveal : undefined,
      KeyH: answerHidden && hintsTaken < hints.length ? takeHint : undefined,
    },
    Boolean(question),
  );

  if (detail.isPending) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 12 }}>
        <CircularProgress size={28} />
      </Box>
    );
  }

  if (!question) {
    return (
      <Container maxWidth="lg">
        <Box sx={{ maxWidth: layout.readingWidth, mx: 'auto', pb: 10 }}>
          <PageHeader title="Не удалось открыть вопрос" back={{ to: '/questions', label: 'Все вопросы' }} />
          <Alert severity="error">{error || 'Вопрос не найден'}</Alert>
        </Box>
      </Container>
    );
  }

  const actionProps = {
    level,
    due,
    // Статус прохождения ещё не загружен: нажатие не имело бы смысла
    completionLoading: isAuthenticated && !progress.isSuccess,
    onSetLevel: handleSetLevel,
    isBookmarked,
    onToggleBookmark: handleBookmarkToggle,
    onShare: handleShareQuestion,
    hasNext: Boolean(nextSlug),
    onNext: goNext,
    onAll: () => navigate('/questions'),
  };

  const practiceSwitch = (
    <FormControlLabel
      sx={{ display: { lg: 'none' }, mr: 0, '& .MuiFormControlLabel-label': { fontSize: '0.8125rem', color: c.textMuted } }}
      control={<Switch size="small" checked={practice.enabled} onChange={practice.toggle} />}
      label="Тренировка"
      labelPlacement="start"
    />
  );

  return (
    <Box sx={{ pb: { xs: 0, md: 10 } }}>
      <ReadingProgress />
      {/* Ширина как у шапки сайта. На широком экране три колонки: вопросы темы, статья, действия. */}
      <Container maxWidth={false} sx={wideFrame}>
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(0, 1fr) 288px', xl: '280px minmax(0, 1fr) 288px' },
            columnGap: { lg: 6, xl: 7 },
            alignItems: 'start',
          }}
        >
          {wide && category && question && (
            <Box sx={{ alignSelf: 'stretch', pt: 6.5, minWidth: 0 }}>
              <TopicNav category={category} currentId={question.id} completed={progress.completed} />
            </Box>
          )}
          <Box sx={{ minWidth: 0, maxWidth: { md: layout.readingWidth + 80, lg: 'none' }, mx: { md: 'auto', lg: 0 }, width: '100%' }}>
            <QuestionHeader
              question={question}
              category={category}
              level={level}
              answersCount={answers.length}
              menu={
                isAdmin ? (
                  <AdminMenu
                    label="Действия с вопросом"
                    items={[
                      {
                        key: 'edit',
                        label: 'Редактировать вопрос',
                        icon: <EditIcon fontSize="small" />,
                        onClick: admin.openQuestionEdit,
                      },
                      {
                        key: 'add-answer',
                        label: 'Добавить ответ',
                        icon: <AddIcon fontSize="small" />,
                        onClick: admin.openAnswerAdd,
                      },
                      {
                        key: 'delete',
                        label: 'Удалить вопрос',
                        icon: <DeleteIcon fontSize="small" />,
                        onClick: admin.openQuestionDelete,
                        danger: true,
                        dividerBefore: true,
                      },
                    ]}
                  />
                ) : undefined
              }
            />

            <DesktopActions {...actionProps} />

            <Box
              component="section"
              id={QUESTION_ANCHOR}
              aria-label="Условие"
              sx={{
                mt: { xs: 2.5, md: 3.5 },
                px: { xs: 2, md: 3 },
                pt: { xs: 1.75, md: 2.25 },
                pb: { xs: 0.5, md: 1 },
                minWidth: 0,
                border: `1px solid ${c.border}`,
                borderRadius: `${radius.xl}px`,
                bgcolor: c.panel,
                scrollMarginTop: layout.headerHeight + 24,
              }}
            >
              <Typography sx={{ mb: 1, fontSize: '0.75rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: c.textSubtle }}>
                Условие
              </Typography>
              <ContentRendererQuestion blocks={question.content} />
            </Box>

            {practiceTask && (
              <PracticeSection
                task={practiceTask}
                slug={question.slug ?? question.id}
                canMarkPassed={!actionProps.completionLoading && (level !== 'passed' || due)}
                onMarkPassed={() => handleSetLevel('passed')}
              />
            )}

            <AnswersSection
              answers={answers}
              onRetry={() => void detail.refetch()}
              expanded={expandedSolutions}
              onToggle={handleSolutionToggle}
              isAdmin={isAdmin}
              onAdd={admin.openAnswerAdd}
              onEdit={admin.openAnswerEdit}
              onDelete={admin.openAnswerDelete}
              hidden={answerHidden}
              onReveal={reveal}
              hints={hints}
              hintsTaken={hintsTaken}
              onHint={takeHint}
              headerExtra={answers.length > 0 ? practiceSwitch : undefined}
            />

            {answers.length > 0 && !answerHidden && (
              <Box
                sx={{
                  mt: { xs: 5, md: 6 },
                  p: { xs: 2, md: 2.5 },
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: 1.5,
                  border: `1px solid ${due ? c.accent : level ? masteryColor(level).fg : c.border}`,
                  borderRadius: `${radius.xl}px`,
                  bgcolor: due ? c.accentSoft : level ? masteryColor(level).bg : c.surface,
                }}
              >
                {due ? (
                  <EventRepeatRounded fontSize="medium" sx={{ color: c.accent }} />
                ) : (
                  level && <MasteryIcon level={level} fontSize="medium" sx={{ color: masteryColor(level).fg }} />
                )}
                <Box sx={{ flex: '1 1 240px', minWidth: 0 }}>
                  <Typography sx={{ fontWeight: 650 }}>
                    {due ? 'Пора повторить этот вопрос' : level ? `Ваша отметка: ${MASTERY_LABEL[level].toLowerCase()}` : 'Насколько хорошо вы знаете ответ?'}
                  </Typography>
                  {hintsTaken > 0 && (
                    <Typography variant="body2" sx={{ color: c.warning, fontWeight: 600 }}>
                      {`Вы взяли ${hintsText(hintsTaken)}`}
                      {hintsTaken >= MAX_HINTS ? ' — с планом ответа максимум «Частично».' : ' — «Прошёл» ещё засчитывается.'}
                    </Typography>
                  )}
                  <Typography variant="body2" sx={{ color: c.textMuted }}>
                    {due
                      ? `Прошлая отметка: ${MASTERY_LABEL[level ?? 'failed'].toLowerCase()}. Ответьте по памяти и отметьте заново — так знание закрепится.`
                      : level === 'passed'
                        ? 'Вопрос засчитан. Вернём его на повторение, пока не забылся: через 7, 21, 60 дней.'
                        : level
                          ? 'Вопрос вернётся на повторение: «Не прошёл» — завтра, «Частично» — через 3 дня.'
                          : 'Отметьте честно: «Прошёл» — можете ответить полностью, «Частично» — знаете суть, но есть пробелы.'}
                  </Typography>
                </Box>
                <Stack direction="row" spacing={0.75} role="group" aria-label="Степень знания">
                  {MASTERY_LEVELS.map((value) => (
                    <Button
                      key={value}
                      size="small"
                      variant={!due && level === value ? 'contained' : 'outlined'}
                      aria-pressed={!due && level === value}
                      disabled={actionProps.completionLoading || capLevel(value, hintsTaken) !== value}
                      // до срока повторное нажатие снимает отметку; когда пора повторить — ставит оценку заново
                      onClick={() => handleSetLevel(!due && level === value ? null : value)}
                      startIcon={<MasteryIcon level={value} />}
                      sx={!due && level === value ? { bgcolor: masteryColor(value).fg, '&:hover': { bgcolor: masteryColor(value).fg } } : { color: masteryColor(value).fg, borderColor: c.border }}
                    >
                      {MASTERY_LABEL[value]}
                    </Button>
                  ))}
                </Stack>
                {nextSlug ? (
                  <Button variant="contained" endIcon={<ArrowForwardIcon />} onClick={level && !due ? goNext : handleCompleteAndNext} disabled={(!level || due) && actionProps.completionLoading}>
                    {level && !due ? 'Следующий вопрос' : hintsTaken >= MAX_HINTS ? 'Частично, дальше' : 'Прошёл, дальше'}
                  </Button>
                ) : (
                  <Button variant="contained" component={RouterLink} to="/questions">
                    Ко всем вопросам
                  </Button>
                )}
              </Box>
            )}

            {isAuthenticated && <MyQuestionPanel questionId={question.id} spaced={answers.length === 0 || answerHidden} />}

            {(prevSlug || nextSlug) && (
              <Stack
                component="nav"
                aria-label="Соседние вопросы"
                direction="row"
                justifyContent="space-between"
                sx={{ mt: 3, pt: 2, borderTop: `1px solid ${c.border}` }}
              >
                {prevSlug ? (
                  <Button component={RouterLink} to={`/questions/${prevSlug}`} color="inherit" startIcon={<ArrowBackIcon />}>
                    Предыдущий
                  </Button>
                ) : (
                  <span />
                )}
                {nextSlug && (
                  <Button component={RouterLink} to={`/questions/${nextSlug}`} color="inherit" endIcon={<ArrowForwardIcon />}>
                    Следующий
                  </Button>
                )}
              </Stack>
            )}

            <MobileActionBar {...actionProps} />
          </Box>

          <Box sx={{ display: { xs: 'none', lg: 'block' }, alignSelf: 'stretch', pt: { lg: 6.5 } }}>
            <QuestionRail
              {...actionProps}
              hasPrev={Boolean(prevSlug)}
              outline={outline}
              activeId={activeSection}
              practice={practice.enabled}
              hasHints={hints.length > 0}
              onTogglePractice={practice.toggle}
            />
          </Box>
        </Box>
      </Container>

      {showScrollTop && (
        <IconButton
          aria-label="Наверх"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          sx={{
            position: 'fixed',
            right: { xs: 16, md: 32 },
            bottom: { xs: 84, md: 32 },
            zIndex: (theme) => theme.zIndex.speedDial,
            width: 40,
            height: 40,
            backgroundColor: c.surface,
            border: `1px solid ${c.border}`,
            '&:hover': { backgroundColor: c.surfaceHover },
          }}
        >
          <ScrollTopIcon fontSize="small" />
        </IconButton>
      )}

      {isAdmin && (
        <>
          <QuestionEditDialog {...admin.questionEdit} categories={categories} />
          <AnswerDialog {...admin.answerEdit} />
          <ConfirmDialog
            open={admin.questionDelete.open}
            title="Удалить вопрос?"
            description={`Вопрос «${question.title}» и все его ответы будут удалены. Это действие нельзя отменить.`}
            confirmText="Удалить вопрос"
            danger
            loading={admin.questionDelete.loading}
            onConfirm={admin.questionDelete.onConfirm}
            onClose={admin.questionDelete.onClose}
          />
          <ConfirmDialog
            open={admin.answerDelete.open}
            title="Удалить ответ?"
            description="Это действие нельзя отменить."
            confirmText="Удалить ответ"
            danger
            loading={admin.answerDelete.loading}
            onConfirm={admin.answerDelete.onConfirm}
            onClose={admin.answerDelete.onClose}
          />
        </>
      )}

      <Snackbar
        open={toast !== null}
        autoHideDuration={2500}
        onClose={(_event, reason) => {
          if (reason !== 'clickaway') setToast(null);
        }}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        sx={{ bottom: { xs: 84, md: 24 } }}
      >
        <Alert severity={toast?.severity ?? 'success'} onClose={() => setToast(null)} sx={{ width: '100%' }}>
          {toast?.message}
        </Alert>
      </Snackbar>
    </Box>
  );
};
