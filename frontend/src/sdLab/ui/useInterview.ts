/**
 * Пробное интервью (перенос `ivStart`/`ivFinish` из `public/sd-lab/lab/lab.js`): 45 минут на главу с чистого листа,
 * пустая карта, без подсказок и эталона; в конце — результат на шаге «Итог».
 *
 * Хуки лежат отдельно от компонентов (`interview.tsx`): правило react-refresh/only-export-components не даёт
 * держать их в одном .tsx.
 */
import { useCallback, useEffect, useRef } from 'react';
import { bitSay, pickLine } from '../../components/ui/bitVoice';
import { useLab } from './useLab';
import type { LabApi } from './useLab';
import type { IvResult } from './state';

/** Длина пробного интервью, минут. */
export const IV_MIN = 45;
/** За сколько до конца полоса таймера краснеет. */
export const IV_LATE_MS = 5 * 60000;

/**
 * true, пока идёт пробное интервью: шаги прячут всё, что подсказывает ответ. Плитки метрик карты остаются.
 *
 * Что скрывает iframe-версия (`lab.css`, правила `body.interview …`):
 * - **Требования:** кнопка «Проверить» (`#reqCheck`, а с ней счёт «Верно N из M» и вывод) и вкладки справки под
 *   требованиями (`[data-tabs="req"]`: с чего начать, что пропустить, карта FR→NFR, будущие FR, понятия NFR).
 *   Ответы требований после финиша открываются сами: `finish()` ставит `reqChecked: true`.
 * - **Заголовок любого шага:** чипы-подсказки `tips` в `StepHead` (`.tips`).
 * - **Карта (дизайн и углубление):**
 *   - кнопки «✨ Эталон» и «📘 Оригинал» (`#ref`, `#refBook`), сравнение с эталоном над картой (`#cmp`) и строка
 *     «как в книге» (`#bookline`);
 *   - блок «что сломалось» (`#broken`);
 *   - правая колонка «Проверка схемы»: заголовок, цели (`#goals`), заголовок «Подсказки» и сами подсказки
 *     (`#warns`) — всё с классом `.ivhide`;
 *   - в палитре — чипы эффектов «что станет лучше/хуже, если добавить» (`.pal-card .chips`);
 *   - в пустой карте — подсказка «Перетащи сюда „Клиент“… или нажми „✨ Эталон“» (`.empty-map span`;
 *     заголовок «Карта пустая» остаётся).
 * - **Карточки проблем углубления:** пояснение к выбранному варианту (`.prob .onote`), подсказка (`.prob .note`),
 *   «🗣️ Как сказать на интервью» (`.prob details`), отметка решённой проблемы: галочка у номера
 *   (`.prob.solved .pnum::after`) и зелёная рамка (`.prob.solved` получает обычный цвет рамки).
 * - **Итог:** закрыт целиком, вместо него карточка «Закончить интервью» (это делает `SumStep`).
 */
export const useInterviewHidden = () => !!useLab().st.interview;

/** Результат по текущему состоянию главы: время, требования, цели схемы на шагах карты, решения углубления. */
export const ivResultOf = (
  api: Pick<LabApi, 'L' | 'st' | 'analyze' | 'reqScore'>,
  now: number,
): IvResult | null => {
  const { L, st, analyze, reqScore } = api;
  const iv = st.interview;
  if (!iv) return null;
  const has = st.graph.nodes.length > 0;
  const goals = L.steps
    .filter((s) => s.kind === 'map' && s.stage)
    .map((s) => {
      const r = analyze(s.stage!);
      return {
        title: s.title,
        list: L.goals[s.stage!].map((g) => ({ text: g.text, ok: has && !!g.check(r) })),
      };
    });
  const probs = L.problems
    .filter((p) => p.options && p.key)
    .map((p) => ({ title: p.title, ok: (p.best || []).includes(st.deep.choices[p.key!]) }));
  return { ms: now - iv.start, limit: IV_MIN, req: reqScore(), goals, probs };
};

const CHEER_GOOD = [
  'Интервью позади, и в срок! Сверь схему с эталоном, пока всё свежее.',
  'Есть! Уложился во время. Теперь самое полезное: разбор.',
];
const CHEER_LATE = [
  'Интервью закончено. Время вылезло, но разбор важнее секундомера.',
  'Готово! Не уложился, зато видно, где тормозил. Глянем итог.',
];

/**
 * Управление пробным интервью: `start()` — спросить, сбросить главу и запустить таймер; `finish()` — спросить,
 * посчитать результат, открыть ответы требований и перейти на «Итог». `active` — интервью идёт.
 */
export const useInterview = () => {
  const lab = useLab();
  const { st, ask, reset } = lab;
  // После `await ask(...)` берём свежее состояние, а не то, что было при клике.
  const latest = useRef(lab);
  useEffect(() => {
    latest.current = lab;
  });

  const start = useCallback(async () => {
    const ok = await ask({
      title: 'Начать пробное интервью?',
      text: `Ответы, карта и решения этой главы будут очищены. На ${IV_MIN} минут скрываются эталон, проверка схемы и пояснения к решениям. Результат покажем в конце.`,
      ok: 'Начать',
      danger: true,
    });
    if (!ok) return;
    const now = Date.now();
    reset({ interview: { start: now, until: now + IV_MIN * 60000 } });
    window.scrollTo({ top: 0 });
  }, [ask, reset]);

  const finish = useCallback(async () => {
    if (!(await ask({ title: 'Закончить интервью и показать результат?', ok: 'Закончить' })))
      return;
    const api = latest.current;
    const R = ivResultOf(api, Date.now());
    if (!R) return;
    api.setSt((s) => ({ ...s, ivResult: R, interview: null, reqChecked: true }));
    const i = api.L.steps.findIndex((s) => s.kind === 'sum');
    api.go(i >= 0 ? i : api.st.step);
    const inTime = R.ms <= R.limit * 60000;
    bitSay(
      pickLine(inTime ? 'sd:iv:ok' : 'sd:iv:late', inTime ? CHEER_GOOD : CHEER_LATE),
      inTime ? 'cheer' : 'calm',
      {
        move: inTime ? 'hop' : 'nod',
      },
    );
  }, [ask]);

  return { active: !!st.interview, interview: st.interview, start, finish };
};
