import { useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { useRoadmapDetails } from '../../queries/roadmaps';
import { useQuestionsByIds } from '../../queries/interview';
import { InterviewFlow } from '../InterviewModePage';
import type { InterviewOptions } from '../../components/interview/session';
import { buildSteps } from './roadmapUtils';

/** Шаг роадмапа короткий: по умолчанию все непройденные вопросы по порядку маршрута. */
const STEP_DEFAULTS: InterviewOptions = { count: 0, order: 'sequential', difficulty: '', onlyNew: true };

/** Собеседование с Битом по одному шагу роадмапа: `/roadmap/:slug/step/:stepId/interview/:questionIndex`. */
export const RoadmapInterviewPage = () => {
  const { slug = '', stepId = '', questionIndex } = useParams<{ slug: string; stepId: string; questionIndex: string }>();
  const [detailQuery] = useRoadmapDetails([slug]);
  const detail = detailQuery?.data;
  const step = useMemo(
    () => (detail ? buildSteps(detail.items, detail.steps).find((s) => s.id === stepId) ?? null : null),
    [detail, stepId],
  );
  const ids = useMemo(() => step?.items.map((i) => i.id) ?? [], [step]);
  const { questions, pending } = useQuestionsByIds(ids);
  const stepNumber = detail ? buildSteps(detail.items, detail.steps).findIndex((s) => s.id === stepId) + 1 : 0;

  return (
    <InterviewFlow
      key={`${slug}:${stepId}`}
      sessionKey={`roadmap:${slug}:${stepId}`}
      questionIndex={questionIndex}
      questions={questions}
      loading={Boolean(detailQuery?.isPending) || (ids.length > 0 && pending)}
      base={`/roadmap/${slug}/step/${stepId}/interview`}
      backUrl={`/roadmap/${slug}`}
      backLabel={detail ? `К роадмапу «${detail.title}»` : 'К роадмапу'}
      emptyText="В этом шаге пока нет вопросов."
      setupTitle={step ? `Шаг ${stepNumber}: ${step.title}` : 'Шаг роадмапа'}
      setupDefaults={STEP_DEFAULTS}
    />
  );
};
