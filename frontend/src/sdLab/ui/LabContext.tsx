/**
 * Общее для всех шагов главы: данные главы, состояние ученика, пересчёт движком, эталон, навигация, тосты и
 * подтверждения. Шаги берут всё через `useLab()`, а не через пропсы.
 */
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import * as E from '../engine';
import type { Deep } from '../types';
import type { LabStep, UiLab } from './labTypes';
import { Ctx } from './useLab';
import type { Adapted, AskOptions, LabApi } from './useLab';
import { fresh, loadState, saveState } from './state';
import type { LabState } from './state';

interface ProviderProps {
  L: UiLab;
  book: { title: string; own?: boolean };
  onSave?: (state: Record<string, unknown>) => void;
  toast: (text: string) => void;
  ask: (o: AskOptions) => Promise<boolean>;
  children: ReactNode;
}

export const LabProvider = ({ L, book, onSave, toast, ask, children }: ProviderProps) => {
  const [st, setRaw] = useState<LabState>(() => {
    const s = loadState(L);
    // #шаг в адресе открывает нужный шаг (ссылка из роадмапа или «поделиться»)
    const i = L.steps.findIndex((x) => x.id === window.location.hash.slice(1));
    return i >= 0 ? { ...s, step: i } : s;
  });
  const defaults = useMemo(() => fresh(L), [L]);
  // Свежий onSave без перезапуска эффекта сохранения.
  const save = useEffectEvent((saved: Record<string, unknown>) => onSave?.(saved));

  const scn = useCallback(
    () => Object.fromEntries(L.scenario.map((x) => [x.id, st.deep.params[x.id]])),
    [L, st.deep.params],
  );
  // На шаге дизайна решения углубления не действуют, но сценарий нагрузки (пик и рост) общий для всех шагов.
  const deepFor = useCallback(
    (stage: string): Deep =>
      stage === 'deep'
        ? st.deep
        : { params: { ...defaults.deep.params, ...scn() }, choices: defaults.deep.choices },
    [st.deep, defaults, scn],
  );
  const analyze = useCallback(
    (stage: string, graph = st.graph) => E.analyze(L, graph, st.est, deepFor(stage), stage),
    [L, st.graph, st.est, deepFor],
  );

  // Эталон под тот же сценарий, но с решениями из книги (best). Подбор дорогой: помним последние результаты.
  const bestChoices = useMemo(
    () =>
      Object.fromEntries(
        L.problems
          .filter((p) => p.options && p.key)
          .map((p) => [p.key as string, (p.best || [p.options![0].v])[0]]),
      ),
    [L],
  );
  const refMemo = useRef(new Map<string, Adapted>());
  const refFor = useCallback(
    (stage: string) => {
      const deep =
        stage === 'deep' ? { params: st.deep.params, choices: bestChoices } : deepFor(stage);
      const k = JSON.stringify([stage, st.est, deep]);
      const memo = refMemo.current;
      let v = memo.get(k);
      if (!v) {
        if (memo.size >= 60) memo.delete(memo.keys().next().value as string);
        v = E.adapt(L, stage, st.est, deep);
        memo.set(k, v);
      }
      return v;
    },
    [L, st.est, st.deep.params, bestChoices, deepFor],
  );

  const stepDoneIn = useCallback(
    (s: LabStep, state: LabState) => {
      if (!state.visited[s.id]) return false;
      if (s.kind === 'req') return state.reqChecked;
      if (s.kind === 'map' && s.stage) {
        if (!state.graph.nodes.length) return false;
        const d =
          s.stage === 'deep'
            ? state.deep
            : {
                params: {
                  ...defaults.deep.params,
                  ...Object.fromEntries(L.scenario.map((x) => [x.id, state.deep.params[x.id]])),
                },
                choices: defaults.deep.choices,
              };
        const r = E.analyze(L, state.graph, state.est, d, s.stage);
        return L.goals[s.stage].every((g) => !!g.check(r));
      }
      return true;
    },
    [L, defaults],
  );

  const setSt = useCallback((fn: (s: LabState) => LabState) => setRaw(fn), []);
  // Сохраняем после изменения, а не в setState: апдейтер должен быть чистым (StrictMode зовёт его дважды).
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const done = L.steps.filter((s) => stepDoneIn(s, st)).length;
    save(saveState(L, { ...st, done }));
  }, [L, st, stepDoneIn]);

  const go = useCallback(
    (i: number) => {
      setSt((s) => {
        const step = Math.max(0, Math.min(L.steps.length - 1, i));
        return { ...s, visited: { ...s.visited, [L.steps[s.step].id]: true }, step };
      });
      window.scrollTo({ top: 0 });
    },
    [L, setSt],
  );

  // Ссылка #шаг на уже открытой главе (роадмап, «назад» в браузере) переключает шаг.
  useEffect(() => {
    const onHash = () => {
      const i = L.steps.findIndex((x) => x.id === window.location.hash.slice(1));
      if (i < 0) return;
      setSt((s) =>
        s.step === i ? s : { ...s, visited: { ...s.visited, [L.steps[s.step].id]: true }, step: i },
      );
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [L, setSt]);

  // Адрес помнит шаг: обновление страницы и ссылка открывают его же.
  useEffect(() => {
    try {
      window.history.replaceState(window.history.state, '', '#' + L.steps[st.step].id);
    } catch {
      /* sandbox без history */
    }
  }, [L, st.step]);

  const reqScore = useCallback(() => {
    let ok = 0,
      total = 0;
    L.requirements.groups.forEach((g, gi) =>
      g.items.forEach((it, ii) => {
        total++;
        if (!!st.req[gi + '.' + ii] === it.in) ok++;
      }),
    );
    return { ok, total };
  }, [L, st.req]);

  const scnVal = useCallback(
    (x: UiLab['scenario'][number], v: number) => (x.unit === '×' ? '×' + v : `${v} ${x.unit}`),
    [],
  );
  const scnText = useCallback(
    () =>
      L.scenario
        .map((x) => `${x.label.toLowerCase()} ${scnVal(x, st.deep.params[x.id])}`)
        .join(', '),
    [L, st.deep.params, scnVal],
  );

  const reset = useCallback(
    (patch: Partial<LabState> = {}) => setSt(() => ({ ...fresh(L), ...patch })),
    [L, setSt],
  );

  const api: LabApi = {
    L,
    st,
    setSt,
    step: L.steps[st.step],
    go,
    stepDone: (s) => stepDoneIn(s, st),
    analyze,
    refFor,
    deepFor,
    scn,
    scnText,
    scnVal,
    reqScore,
    bk: (b, own) => (book.own ? own : b),
    bookTitle: book.title,
    toast,
    ask,
    reset,
  };
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
};
