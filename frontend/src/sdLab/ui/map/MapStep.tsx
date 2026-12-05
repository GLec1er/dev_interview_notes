/**
 * Шаг «Дизайн» и «Углубление»: палитра, доска, проверка схемы, метрики, эталон и проблемы углубления.
 * Здесь же история правок (⌘Z / ⌘⇧Z), выделение, контекстное меню, быстрый поиск блока («/»),
 * автораскладка и режим во весь экран.
 */
import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import {
  Autocomplete,
  Box,
  Button,
  Dialog,
  Divider,
  IconButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  Add,
  AccountTree,
  AutoAwesome,
  AutoFixHigh,
  CenterFocusStrong,
  CloseFullscreen,
  DeleteOutline,
  DeleteSweep,
  InfoOutlined,
  MenuBook,
  OpenInFull,
  Redo,
  Undo,
  ZoomIn,
  ZoomOut,
} from '@mui/icons-material';
import { radius, useTokens } from '../../../theme/tokens';
import { useTheme } from '../../../context/theme-context';
import { bitSay } from '../../../components/ui/bitVoice';
import * as E from '../../engine';
import type { Edge, Graph } from '../../types';
import { fmt, pct } from '../format';
import { LabCard, StepHead, T } from '../kit';
import type { UiBlock } from '../labTypes';
import { useLab } from '../useLab';
import { Board } from './Board';
import type { BoardHandle } from './Board';
import { blockColor } from './blockMeta';
import { BlockIcon } from './blockVisual';
import { autoLayout, freePos, rectOf } from './geometry';
import { Inspector } from './Inspector';
import { Palette } from './Palette';
import { Broken, Checks, Compare, Kpis, ScenarioBar } from './Panels';
import { Problems } from './Problems';

const HISTORY = 100;
const has = (spec: string | string[], t: string) => ([] as string[]).concat(spec).includes(t);

/** Кнопка панели инструментов карты: иконка с подсказкой. */
const Tool = ({
  title,
  icon,
  onClick,
  disabled,
}: {
  title: string;
  icon: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) => (
  <Tooltip title={title}>
    <span>
      <IconButton
        size="small"
        onClick={onClick}
        disabled={disabled}
        aria-label={title}
        sx={{ borderRadius: `${radius.sm}px` }}
      >
        {icon}
      </IconButton>
    </span>
  </Tooltip>
);

export const MapStep = () => {
  const { L, st, setSt, step, go, deepFor, refFor, bk, scnText, toast, ask } = useLab();
  const tokens = useTokens();
  const { c } = tokens;
  const { mode } = useTheme();
  const stage = step.stage!;
  const deep = stage === 'deep';
  const unit = L.unit || 'rps';
  const board = useRef<BoardHandle>(null);
  const root = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [inspect, setInspect] = useState<string | null>(null);
  const [selEdge, setSelEdge] = useState<number | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [full, setFull] = useState(false);
  const [dropping, setDropping] = useState(false);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [quick, setQuick] = useState(false);
  const [hist, setHist] = useState<{ past: Graph[]; future: Graph[] }>({ past: [], future: [] });
  // Граф «прямо сейчас»: несколько правок в одном обработчике (добавить блок и сразу провести стрелку)
  // видят результат друг друга, не дожидаясь отрисовки.
  const graphRef = useRef(st.graph);
  useLayoutEffect(() => {
    graphRef.current = st.graph;
  }, [st.graph]);

  // Расчёт зависит от состава схемы и настроек, но не от координат: перетаскивание его не трогает.
  const topo = JSON.stringify([st.graph.nodes.map((n) => [n.id, n.type, n.cfg]), st.graph.edges]);
  const r = useMemo(
    () => E.analyze(L, st.graph, st.est, deepFor(stage), stage),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- topo вместо st.graph: координаты не влияют на расчёт
    [L, topo, st.est, deepFor, stage],
  );
  const A = useMemo(() => refFor(stage), [refFor, stage]);

  // Бит радуется, когда все цели шага впервые выполнены.
  const goals = L.goals[stage] || [];
  const allDone = !!st.graph.nodes.length && goals.every((g) => !!g.check(r));
  const wasDone = useRef(allDone);
  useEffect(() => {
    if (allDone && !wasDone.current && !st.interview)
      bitSay(
        deep ? 'Углубление закрыто — схема держит удар!' : 'Схема держит нагрузку. Все цели шага!',
        'cheer',
        { move: 'hop' },
      );
    wasDone.current = allDone;
  }, [allDone, deep, st.interview]);

  // ----- граф и история -----
  const put = useCallback(
    (g: Graph) => {
      graphRef.current = g;
      setSt((s) => ({ ...s, graph: g }));
    },
    [setSt],
  );
  const commit = useCallback(
    (fn: (g: Graph) => Graph, opts: { history?: boolean } = {}) => {
      const cur = graphRef.current,
        g = fn(cur);
      if (g === cur) return;
      if (opts.history !== false)
        setHist((h) => ({ past: [...h.past.slice(-HISTORY + 1), cur], future: [] }));
      put(g);
    },
    [put],
  );
  const undo = useCallback(() => {
    const prev = hist.past.at(-1);
    if (!prev) return;
    setHist({ past: hist.past.slice(0, -1), future: [...hist.future, graphRef.current] });
    put(prev);
    setSelEdge(null);
  }, [hist, put]);
  const redo = useCallback(() => {
    const next = hist.future.at(-1);
    if (!next) return;
    setHist({ past: [...hist.past, graphRef.current], future: hist.future.slice(0, -1) });
    put(next);
    setSelEdge(null);
  }, [hist, put]);

  const nameOf = (type: string | undefined) => (type && L.blocks[type]?.name) || '';
  const typeOf = (id: string) => st.graph.nodes.find((n) => n.id === id)?.type;

  // Блок добавляется сразу рабочим: с типовыми стрелками, нужными соседями (bring) и без заменённых стрелок (drop).
  const addNode = (type: string, at?: [number, number]) => {
    const def = L.blocks[type],
      have = st.graph.nodes.find((n) => n.type === type);
    if (have && !def.multi) {
      setSelected(new Set([have.id]));
      setInspect(have.id);
      board.current?.focusNode(have.id);
      toast(
        `«${def.name}» уже на карте. Второй ничего не получит: потоки идут через первый, а масштабируется блок сам, репликами.`,
      );
      return;
    }
    const rects = board.current?.rects() || new Map();
    const pos = freePos(
      st.graph.nodes.map((n) => rectOf(rects, n)),
      at || (def.pos as [number, number]) || board.current?.center() || [40, 40],
    );
    const before = st.graph,
      res = E.addBlock(L, before, type, pos);
    const key = (e: Edge) => e.from + '>' + e.to,
      old = new Set(before.edges.map(key));
    const nm = (g: Graph, id: string) => nameOf(g.nodes.find((n) => n.id === id)?.type);
    const added = res.graph.edges.filter((e) => !old.has(key(e)));
    commit(() => res.graph);
    setSelected(new Set([res.id]));
    const parts = [`Добавлен «${def.name}»`];
    if (res.brought.length)
      parts.push(
        `вместе с ним «${res.brought.map((t) => nameOf(t)).join('», «')}», без него он бесполезен`,
      );
    if (added.length)
      parts.push(
        `стрелки: ${added.map((e) => nm(res.graph, e.from) + ' → ' + nm(res.graph, e.to)).join(', ')}`,
      );
    if (res.dropped?.length)
      parts.push(
        `убрана стрелка ${res.dropped.map((e) => nm(before, e.from) + ' → ' + nm(before, e.to)).join(', ')}, он её заменяет`,
      );
    toast(parts.join('; ') + '.' + (added.length ? '' : ' Проведи к нему стрелки.'));
  };

  // Стрелка проводится, если она осмысленна; перевёрнутую разворачиваем, бессмысленную объясняем.
  const link = (from: string, to: string) => {
    const a = typeOf(from),
      b = typeOf(to);
    if (from === to || !a || !b) return;
    if (!E.canLink(L, a, b)) {
      if (E.canLink(L, b, a)) {
        commit((g) =>
          g.edges.some((e) => e.from === to && e.to === from)
            ? g
            : { ...g, edges: [...g.edges, { from: to, to: from }] },
        );
        toast(`Развернул стрелку: запрос идёт от «${nameOf(b)}» к «${nameOf(a)}».`);
        return;
      }
      const ok = E.linkTargets(L, a).map(nameOf);
      toast(
        `Стрелка «${nameOf(a)} → ${nameOf(b)}» не нужна. ${L.linkWhy?.(a, b) || ''} ${
          ok.length
            ? `Из «${nameOf(a)}» стрелка ведёт в: ${ok.join(', ')}.`
            : `«${nameOf(a)}» никого не вызывает, стрелки идут только к нему.`
        }`.replace(/ {2,}/g, ' '),
      );
      return;
    }
    commit((g) =>
      g.edges.some((e) => e.from === from && e.to === to)
        ? g
        : { ...g, edges: [...g.edges, { from, to }] },
    );
  };

  const removeNodes = (ids: string[]) => {
    const set = new Set(ids);
    commit((g) => ({
      nodes: g.nodes.filter((n) => !set.has(n.id)),
      edges: g.edges.filter((e) => !set.has(e.from) && !set.has(e.to)),
    }));
    setSelected(new Set());
    if (inspect && set.has(inspect)) setInspect(null);
    setSelEdge(null);
    if (ids.length > 1) toast(`Убрано блоков: ${ids.length}. ⌘Z вернёт.`);
  };
  const removeEdge = (i: number) => {
    commit((g) => ({ ...g, edges: g.edges.filter((_e, k) => k !== i) }));
    setSelEdge(null);
    setHint(null);
  };

  const stuck = (e: Edge) => {
    const a = typeOf(e.from)!,
      b = typeOf(e.to)!;
    const tips = L.flows
      .filter((f) => f.chain.some((t, i) => i && has(f.chain[i - 1], a) && has(t, b)))
      .map((f) => r.flows.find((x) => x.id === f.id)!)
      .filter((f) => !f.ok && f.missing && f.missing[0])
      .map(
        (f) =>
          `«${f.label}» обрывается дальше: нужна стрелка ${nameOf(f.missing![0]!)} → ${([] as string[]).concat(f.missing![1]).map(nameOf).join(' или ')}.`,
      );
    return tips.join(' ') || 'Ни одному потоку главы эта стрелка не нужна.';
  };
  const edgeTitle = (e: Edge) => {
    const k = e.from + '>' + e.to,
      loads = r.edgeLoad[k] || {},
      pass = r.edgePass[k] || {},
      fl = r.flows.filter((f) => loads[f.id] > 0);
    const head = `«${nameOf(typeOf(e.from))}» вызывает «${nameOf(typeOf(e.to))}».`;
    return fl.length
      ? `${head} По стрелке идёт: ${fl
          .map(
            (f) =>
              `${f.label} ${fmt(pass[f.id] ?? loads[f.id])} ${unit}${(pass[f.id] ?? loads[f.id]) < loads[f.id] * 0.995 ? ` из нужных ${fmt(loads[f.id])}: остальное отвалилось на перегруженном блоке раньше` : ''}`,
          )
          .join(', ')}.`
      : `${head} По стрелке пока ничего не идёт. ${r.nodes[e.to]?.why?.text || stuck(e)}`;
  };

  const loadRef = (g: Graph, text: string) => {
    commit(() => JSON.parse(JSON.stringify(g)) as Graph);
    setSelected(new Set());
    setInspect(null);
    toast(text);
    setTimeout(() => board.current?.fit(), 60);
  };
  const layout = () => {
    const pos = autoLayout(st.graph, board.current?.rects() || new Map());
    commit((g) => ({
      ...g,
      nodes: g.nodes.map((n) => (pos.has(n.id) ? { ...n, ...pos.get(n.id)! } : n)),
    }));
    setTimeout(() => board.current?.fit(), 60);
    toast('Разложил слева направо по ходу запроса. ⌘Z вернёт прежнюю раскладку.');
  };
  const clear = async () => {
    if (
      !(await ask({
        title: 'Очистить карту?',
        text: 'Все блоки и стрелки уйдут с карты. ⌘Z вернёт их.',
        ok: 'Очистить',
        danger: true,
      }))
    )
      return;
    commit(() => ({ nodes: [], edges: [] }));
    setSelected(new Set());
    setInspect(null);
  };
  const autoTune = (id: string) => {
    const g = st.graph.nodes.find((n) => n.id === id)!,
      def = L.blocks[g.type];
    const res = E.sizeFor(L, st.graph, st.est, deepFor(stage), stage, id)!,
      cfg = res.cfg,
      n = res.r.nodes[id];
    commit((gr) => ({ ...gr, nodes: gr.nodes.map((x) => (x.id === id ? { ...x, cfg } : x)) }));
    const what = (
      {
        sql: `${cfg.shards} шард., реплик ${cfg.replicas}`,
        kafka: `${cfg.brokers} брокер., ${cfg.partitions} парт.`,
        rabbit: `${cfg.queues} очеред.`,
        kv: `${cfg.shards} шард., реплик ${cfg.replicas}${cfg.near === 'on' ? ', L1' : ''}`,
      } as Record<string, string>
    )[def.tune!];
    const reads =
      def.tune === 'sql' && n.wload < 0.2 * n.load
        ? ' Почти всё здесь чтения: кэш перед БД обойдётся дешевле реплик.'
        : '';
    toast(
      res.ok
        ? `Подобрал: ${what}. Загрузка ${pct(n.util)}.${reads}`
        : `Даже ${what} не хватает (${pct(n.util)}). ${n.need ? 'Нужно: ' + n.need + '.' : ''}`,
    );
  };
  const openBlock = (id: string) => {
    setSelected(new Set([id]));
    setInspect(id);
    root.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  // ----- клавиатура: история, быстрый поиск, закрытие инспектора и полного экрана -----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (/INPUT|TEXTAREA|SELECT/.test(t.tagName) || t.isContentEditable || quick) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && (e.key === 'z' || e.key === 'я') && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if (
        mod &&
        (((e.key === 'z' || e.key === 'я') && e.shiftKey) || e.key === 'y' || e.key === 'н')
      ) {
        e.preventDefault();
        redo();
      } else if (e.key === '/' && !mod) {
        e.preventDefault();
        setQuick(true);
      } else if (e.key === 'Escape' && inspect) {
        // сначала закрываем открытое поверх карты, потом уже выходим из полного экрана
        setInspect(null);
      } else if (e.key === 'Escape' && full) {
        setFull(false);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [undo, redo, full, quick, inspect]);
  useEffect(() => {
    document.body.style.overflow = full ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [full]);

  const inspected = inspect ? st.graph.nodes.find((n) => n.id === inspect) : undefined;
  const colorOf = useCallback(
    (b: UiBlock | undefined) => (b ? blockColor(b, mode) : c.textSubtle),
    [mode, c.textSubtle],
  );
  const canLink = useCallback((a: string, b: string) => E.canLink(L, a, b), [L]);
  const iv = !!st.interview;

  const toolbar = (
    <Stack
      direction="row"
      alignItems="center"
      flexWrap="wrap"
      useFlexGap
      spacing={0.25}
      sx={{ rowGap: 0.75 }}
    >
      <Tool
        title="Отменить (⌘Z)"
        icon={<Undo fontSize="small" />}
        onClick={undo}
        disabled={!hist.past.length}
      />
      <Tool
        title="Повторить (⌘⇧Z)"
        icon={<Redo fontSize="small" />}
        onClick={redo}
        disabled={!hist.future.length}
      />
      <Divider orientation="vertical" flexItem sx={{ mx: 0.5 }} />
      <Tool
        title="Уменьшить (⌘ + колесо)"
        icon={<ZoomOut fontSize="small" />}
        onClick={() => board.current?.zoomBy(1 / 1.2)}
      />
      <Tool
        title="Вписать схему"
        icon={<CenterFocusStrong fontSize="small" />}
        onClick={() => board.current?.fit()}
      />
      <Tool
        title="Увеличить"
        icon={<ZoomIn fontSize="small" />}
        onClick={() => board.current?.zoomBy(1.2)}
      />
      <Tool
        title="Разложить по ходу запроса"
        icon={<AccountTree fontSize="small" />}
        onClick={layout}
        disabled={st.graph.nodes.length < 2}
      />
      <Tool
        title={full ? 'Свернуть (Esc)' : 'Во весь экран'}
        icon={full ? <CloseFullscreen fontSize="small" /> : <OpenInFull fontSize="small" />}
        onClick={() => setFull((v) => !v)}
      />
      <Divider orientation="vertical" flexItem sx={{ mx: 0.5 }} />
      <Button
        size="small"
        startIcon={<Add />}
        onClick={() => setQuick(true)}
        sx={{ whiteSpace: 'nowrap' }}
      >
        Блок{' '}
        <Box
          component="kbd"
          sx={{
            ml: 0.75,
            px: 0.5,
            border: `1px solid ${c.border}`,
            borderRadius: '4px',
            fontSize: '0.68rem',
            color: c.textSubtle,
            display: { xs: 'none', sm: 'inline' },
          }}
        >
          /
        </Box>
      </Button>
      {!iv && (
        <>
          <Tooltip
            title={`Эталон под текущий сценарий: ${bk('оригинал из книги', 'типовая схема')} или его адаптация`}
          >
            <Button
              size="small"
              variant="contained"
              disableElevation
              startIcon={<AutoAwesome />}
              onClick={() =>
                loadRef(
                  A.graph,
                  A.original
                    ? `Разложен эталон: при этом сценарии ${bk('схема из книги', 'типовая схема')} выдерживает нагрузку как есть.`
                    : `Эталон адаптирован под сценарий (${scnText()}): ${A.changes.join('; ')}.${A.ok ? '' : ' Но и так не выдерживает: причины над картой.'}`,
                )
              }
              sx={{ whiteSpace: 'nowrap' }}
            >
              Эталон
            </Button>
          </Tooltip>
          <Tooltip title={bk('Схема ровно как в книге', 'Типовая схема без подгонки')}>
            <Button
              size="small"
              startIcon={<MenuBook />}
              onClick={() =>
                loadRef(
                  E.refGraph(L, stage),
                  bk(
                    'Разложена схема ровно как в книге.',
                    'Разложена типовая схема без подгонки.',
                  ) + ' Сравни её метрики с адаптацией под нагрузку.',
                )
              }
              sx={{ whiteSpace: 'nowrap' }}
            >
              Оригинал
            </Button>
          </Tooltip>
        </>
      )}
      <Tool
        title="Очистить карту"
        icon={<DeleteSweep fontSize="small" />}
        onClick={() => void clear()}
        disabled={!st.graph.nodes.length}
      />
    </Stack>
  );

  const flowsIn = L.flows.filter((f) => !f.optional);
  const boardArea = (
    <Box
      ref={root}
      sx={{
        position: 'relative',
        flex: 1,
        minHeight: full ? 0 : { xs: 460, md: 560 },
        height: full ? 'auto' : { xs: '62vh', md: '68vh' },
        maxHeight: full ? 'none' : 860,
      }}
    >
      <Board
        ref={board}
        graph={st.graph}
        r={r}
        unit={unit}
        min={L.board}
        colorOf={colorOf}
        selected={selected}
        selEdge={selEdge}
        show={st.show}
        full={full}
        canLink={canLink}
        edgeTitle={edgeTitle}
        onSelect={(ids, m = 'set') =>
          setSelected((s) => {
            if (m === 'set') return new Set(ids);
            const n = new Set(s);
            ids.forEach((id) => (m === 'toggle' && n.has(id) ? n.delete(id) : n.add(id)));
            return n;
          })
        }
        onSelectEdge={(i) => {
          setSelEdge(i);
          if (i != null) setSelected(new Set());
        }}
        onMove={(pos, o) =>
          commit(
            (g) => ({
              ...g,
              nodes: g.nodes.map((n) => (pos.has(n.id) ? { ...n, ...pos.get(n.id)! } : n)),
            }),
            { history: !o?.silent },
          )
        }
        onLink={link}
        onDelete={removeNodes}
        onDeleteEdge={removeEdge}
        onOpen={(id) => setInspect(id)}
        onContext={(id, x, y) => setMenu({ id, x, y })}
        onHint={setHint}
      />
      {dropping && (
        <Box
          sx={{
            position: 'absolute',
            inset: 0,
            border: `2px dashed ${c.accent}`,
            borderRadius: `${radius.md}px`,
            bgcolor: c.accentSoft,
            pointerEvents: 'none',
            display: 'grid',
            placeItems: 'center',
            fontWeight: 600,
            color: c.accent,
          }}
        >
          Отпусти, чтобы поставить блок сюда
        </Box>
      )}
      {!st.graph.nodes.length && !dropping && (
        <Box
          sx={{
            position: 'absolute',
            inset: 0,
            display: 'grid',
            placeItems: 'center',
            pointerEvents: 'none',
            textAlign: 'center',
            p: 3,
          }}
        >
          <Box>
            <Typography sx={{ fontWeight: 700, fontSize: '1.05rem' }}>Карта пустая</Typography>
            <Typography sx={{ color: c.textMuted, fontSize: '0.88rem', mt: 0.5, maxWidth: 380 }}>
              Перетащи сюда «Клиент» из палитры, нажми <b>/</b> и найди блок
              {iv ? '' : ' или разложи «Эталон»'}.
            </Typography>
          </Box>
        </Box>
      )}
      {hint && (
        <Box
          role="status"
          sx={{
            position: 'absolute',
            left: 10,
            bottom: 10,
            right: { xs: 10, sm: 190 },
            p: 1,
            px: 1.25,
            borderRadius: `${radius.md}px`,
            bgcolor: c.surface,
            border: `1px solid ${c.border}`,
            boxShadow: tokens.shadow.md,
            fontSize: '0.8rem',
            lineHeight: 1.45,
            zIndex: 7,
          }}
        >
          {T(hint)}
        </Box>
      )}
      {inspected && (
        <Box
          sx={{
            position: 'absolute',
            top: 8,
            bottom: 8,
            right: 8,
            width: { xs: 'calc(100% - 16px)', sm: 360 },
            borderRadius: `${radius.lg}px`,
            border: `1px solid ${c.border}`,
            boxShadow: tokens.shadow.lg,
            overflow: 'hidden',
            zIndex: 8,
          }}
        >
          <Inspector
            g={inspected}
            r={r}
            onClose={() => setInspect(null)}
            onDelete={() => removeNodes([inspected.id])}
            onCfg={(cfg, note) => {
              commit((g) => ({
                ...g,
                nodes: g.nodes.map((x) => (x.id === inspected.id ? { ...x, cfg } : x)),
              }));
              if (note) toast(note);
            }}
            onAutoTune={() => autoTune(inspected.id)}
            onDeleteEdge={removeEdge}
          />
        </Box>
      )}
    </Box>
  );

  const palette = (
    <Palette
      r={r}
      stage={stage}
      onAdd={(t) => addNode(t)}
      onDragging={setDropping}
      onDrop={(t, x, y) => {
        const p = board.current?.toWorld(x, y);
        if (p) addNode(t, [Math.round(p[0] / 10) * 10 - 90, Math.round(p[1] / 10) * 10 - 30]);
      }}
    />
  );

  const nb = st.graph.nodes.filter((g) => !L.blocks[g.type]?.extra).length;
  const mapCard = (
    <LabCard
      sx={{
        p: { xs: 1.25, md: 1.5 },
        display: 'flex',
        flexDirection: 'column',
        gap: 1,
        minWidth: 0,
        ...(full && { height: '100%', borderRadius: 0, border: 0 }),
      }}
    >
      <Stack direction={{ xs: 'column', xl: 'row' }} spacing={1} alignItems={{ xl: 'center' }}>
        <ScenarioBar compact />
        {toolbar}
      </Stack>
      <Typography sx={{ fontSize: '0.74rem', color: c.textMuted }}>
        📐 На входе из оценки:{' '}
        {/* разделитель вне неразрывного куска: иначе в строке нет мест для переноса и на телефоне она вылезает */}
        {flowsIn.map((f) => (
          <Fragment key={f.id}>
            <Box component="span" sx={{ whiteSpace: 'nowrap' }}>
              <Box
                component="i"
                sx={{
                  display: 'inline-block',
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  bgcolor: f.color,
                  mr: 0.5,
                }}
              />
              {f.label} {fmt(f.rate(r.d))}/с
            </Box>
            {' · '}
          </Fragment>
        ))}
        <Box
          component="button"
          type="button"
          onClick={() => go(L.steps.findIndex((x) => x.kind === 'est'))}
          sx={{
            all: 'unset',
            cursor: 'pointer',
            color: c.accent,
            fontWeight: 600,
            '&:hover': { textDecoration: 'underline' },
          }}
        >
          изменить
        </Box>
        {' · '}
        {bk('📘 по книге', '📘 основа')}: {nb} · 🧪 эксперименты: {st.graph.nodes.length - nb}
      </Typography>
      {!full && <Compare r={r} A={A} />}
      {boardArea}
      <Typography
        sx={{ fontSize: '0.72rem', color: c.textSubtle, display: { xs: 'none', md: 'block' } }}
      >
        <InfoOutlined sx={{ fontSize: 13, verticalAlign: '-2px', mr: 0.5 }} />
        Тяни пустое место — двигать карту · ⌘/Ctrl + колесо — масштаб · Shift + тянуть — выделить
        рамкой · кружок на краю блока — стрелка · Delete — удалить · ⌘Z — отменить · правый клик по
        блоку — меню. Стрелка значит «вызывает», точки — запросы, серый пунктир — по стрелке ничего
        не идёт.
      </Typography>
    </LabCard>
  );

  // Пункты контекстного меню блока: считаем до разметки, не в IIFE внутри неё.
  const menuId = menu?.id ?? '';
  const menuNode = menu ? st.graph.nodes.find((n) => n.id === menuId) : undefined;
  const menuBlock = menuNode && L.blocks[menuNode.type];
  const many = selected.size > 1 && selected.has(menuId);
  const menuItems = menuBlock
    ? [
        <MenuItem key="open" onClick={() => (setInspect(menuId), setMenu(null))}>
          <ListItemIcon>
            <InfoOutlined fontSize="small" />
          </ListItemIcon>
          <ListItemText>Детали «{menuBlock.name}»</ListItemText>
        </MenuItem>,
        menuBlock.tune && E.sizable(menuBlock.tune) ? (
          <MenuItem key="tune" onClick={() => (autoTune(menuId), setMenu(null))}>
            <ListItemIcon>
              <AutoFixHigh fontSize="small" />
            </ListItemIcon>
            <ListItemText>Подобрать под нагрузку</ListItemText>
          </MenuItem>
        ) : null,
        <Divider key="d" />,
        <MenuItem
          key="del"
          onClick={() => (removeNodes(many ? [...selected] : [menuId]), setMenu(null))}
          sx={{ color: c.danger }}
        >
          <ListItemIcon>
            <DeleteOutline fontSize="small" sx={{ color: c.danger }} />
          </ListItemIcon>
          <ListItemText>{many ? `Удалить выделенные (${selected.size})` : 'Удалить'}</ListItemText>
        </MenuItem>,
      ]
    : null;

  return (
    <Box>
      <StepHead
        intro={
          deep
            ? 'Схема та же, но теперь появляются проблемы. Выбирай решения в карточках под картой, крути нагрузку и пробуй необязательные блоки: метрики покажут, что стало лучше и что хуже.'
            : 'Собери архитектуру. Каждый поток должен дойти от клиента до своих данных. Попробуй и необязательные блоки: у каждого в палитре видно, что изменится, если его добавить.'
        }
      />
      <Kpis r={r} stage={stage} />
      {st.graph.nodes.length > 0 && <Broken r={r} />}
      <Box
        sx={
          full
            ? {
                position: 'fixed',
                inset: 0,
                zIndex: 1300,
                bgcolor: c.bg,
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', md: '280px minmax(0, 1fr)' },
                gridTemplateRows: 'minmax(0, 1fr)',
              }
            : {
                display: 'grid',
                gap: 1.5,
                gridTemplateColumns: {
                  xs: '1fr',
                  md: '260px minmax(0, 1fr)',
                  lg: '270px minmax(0, 1fr) 280px',
                },
                alignItems: 'start',
              }
        }
      >
        <Box
          sx={{
            order: { xs: 2, md: 0 },
            ...(full
              ? {
                  display: { xs: 'none', md: 'flex' },
                  flexDirection: 'column',
                  p: 1.5,
                  borderRight: `1px solid ${c.border}`,
                  bgcolor: c.surface,
                  minHeight: 0,
                }
              : {
                  position: { md: 'sticky' },
                  top: { md: 72 },
                  height: { md: 'calc(100vh - 96px)' },
                  maxHeight: { xs: 520, md: 'none' },
                  display: 'flex',
                  flexDirection: 'column',
                  bgcolor: c.surface,
                  border: `1px solid ${c.border}`,
                  borderRadius: `${radius.lg}px`,
                  p: 1.25,
                  minWidth: 0,
                }),
          }}
        >
          {palette}
        </Box>
        <Box
          sx={{
            order: { xs: 1, md: 0 },
            minWidth: 0,
            ...(full && { display: 'flex', flexDirection: 'column', minHeight: 0 }),
          }}
        >
          {mapCard}
        </Box>
        {!full && (
          <LabCard sx={{ order: 3, gridColumn: { md: '1 / -1', lg: 'auto' }, p: 1.75 }}>
            <Checks r={r} stage={stage} />
          </LabCard>
        )}
      </Box>
      {deep && <Problems r={r} onOpen={openBlock} />}

      <Menu
        open={!!menu}
        onClose={() => setMenu(null)}
        anchorReference="anchorPosition"
        anchorPosition={menu ? { top: menu.y, left: menu.x } : undefined}
        slotProps={{ paper: { sx: { minWidth: 220 } } }}
      >
        {menuItems}
      </Menu>

      <Dialog
        open={quick}
        onClose={() => setQuick(false)}
        fullWidth
        maxWidth="sm"
        slotProps={{ paper: { sx: { position: 'fixed', top: '12vh', m: 0 } } }}
      >
        <Autocomplete
          open
          autoHighlight
          openOnFocus
          disablePortal
          options={Object.entries(L.blocks)}
          groupBy={([, b]) => (b.extra ? '🧪 Эксперименты' : bk('📘 По книге', '📘 Основа'))}
          getOptionLabel={([, b]) => b.name}
          filterOptions={(opts, { inputValue }) => {
            const s = inputValue.trim().toLowerCase();
            return s
              ? opts.filter(([, b]) =>
                  [b.name, b.tag, b.group].some((x) => x && String(x).toLowerCase().includes(s)),
                )
              : opts;
          }}
          onChange={(_e, v) => {
            if (v) {
              setQuick(false);
              addNode(v[0], board.current?.center());
            }
          }}
          onClose={(_e, reason) => reason === 'escape' && setQuick(false)}
          renderOption={(props, [t, b]) => {
            const { key, ...rest } = props as typeof props & { key: string };
            return (
              <Box
                component="li"
                key={key || t}
                {...rest}
                sx={{ display: 'flex', gap: 1.25, alignItems: 'center' }}
              >
                <BlockIcon b={b} size={18} />
                <Box sx={{ minWidth: 0 }}>
                  <Typography sx={{ fontWeight: 600, fontSize: '0.88rem' }}>{b.name}</Typography>
                  <Typography sx={{ fontSize: '0.74rem', color: c.textSubtle }} noWrap>
                    {[b.group, b.tag].filter(Boolean).join(' · ')}
                  </Typography>
                </Box>
                {st.graph.nodes.some((n) => n.type === t) && (
                  <Typography
                    sx={{ ml: 'auto', fontSize: '0.7rem', color: c.success, fontWeight: 600 }}
                  >
                    на карте
                  </Typography>
                )}
              </Box>
            );
          }}
          renderInput={(params) => (
            <TextField
              {...params}
              autoFocus
              placeholder="Какой блок добавить? Kafka, Redis, CDN…"
            />
          )}
          slotProps={{ listbox: { sx: { maxHeight: '50vh' } } }}
          sx={{ p: 1.5 }}
        />
      </Dialog>
    </Box>
  );
};
