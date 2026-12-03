import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Button,
  IconButton,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  Fullscreen,
  FullscreenExit,
  Pause,
  PlayArrow,
  Replay,
  SkipNext,
  SkipPrevious,
} from '@mui/icons-material';
import { fonts, layout, radius, useTokens } from '../../../theme/tokens';
import { Diagram } from './Diagram';
import { DRAWER_WIDTH, DetailsDrawer, type DrawerItem, type LinkRef } from './DetailsDrawer';
import { DATA_EDGES, DATA_NODES } from './data';
import { INFRA_EDGES, INFRA_NODES } from './infra';
import { CROSS_CUTTING, LAYERS, REQUEST_FLOW } from './layers';
import { LayersView } from './LayersView';
import {
  KIND_LABEL,
  edgeKey,
  kindColors,
  type DiagramEdge,
  type DiagramNode,
  type Kind,
} from './types';

/**
 * Схема системы для разбора архитектуры. Описание блоков — в infra.ts / data.ts / layers.ts,
 * факты из кода (поля таблиц, эндпоинты, маршруты, compose) — в facts.ts.
 */

type View = 'infra' | 'layers' | 'data';

const VIEW_HINT: Record<View, string> = {
  infra:
    'Нажми на блок или на подпись стрелки — справа откроются детали: что внутри, эндпоинты, конфиг, связи и файлы.',
  layers:
    'Запрос проходит слои сверху вниз. Нажми на слой — откроются middleware, все роутеры с эндпоинтами и таблицы.',
  data: 'Стрелка ведёт от таблицы с внешним ключом к таблице, на которую он ссылается. Нажми на таблицу — увидишь все поля и индексы.',
};

const GRAPHS: Record<
  Exclude<View, 'layers'>,
  { nodes: DiagramNode[]; edges: DiagramEdge[]; width: number; height: number }
> = {
  infra: { nodes: INFRA_NODES, edges: INFRA_EDGES, width: 1500, height: 720 },
  data: { nodes: DATA_NODES, edges: DATA_EDGES, width: 1590, height: 840 },
};

const TABLE_IDS = Object.fromEntries(DATA_NODES.map((n) => [n.title, n.id]));
const FLOW_INTERVAL = 2200;

export const AdminArchitecture: React.FC = () => {
  const { c } = useTokens();
  const [view, setView] = useState<View>('infra');
  const [selected, setSelected] = useState<string | null>(null);
  const [flowStep, setFlowStep] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const diagramBox = useRef<HTMLDivElement>(null);

  const toggle = useCallback((id: string) => {
    setFlowStep(null);
    setPlaying(false);
    setSelected((cur) => (cur === id ? null : id));
  }, []);

  /** Переход из панели: на блок/связь текущего вида или на таблицу на схеме данных. */
  const navigate = useCallback(
    (id: string) => {
      setFlowStep(null);
      setPlaying(false);
      if (
        view !== 'data' &&
        DATA_NODES.some((n) => n.id === id) &&
        !INFRA_NODES.some((n) => n.id === id)
      ) {
        setView('data');
      }
      setSelected(id);
    },
    [view],
  );

  const changeView = (v: View) => {
    setView(v);
    setSelected(null);
    setFlowStep(null);
    setPlaying(false);
  };

  /* --- Полноэкранный режим --- */
  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === root.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void root.current?.requestFullscreen?.();
  };

  /* --- Esc закрывает панель / останавливает проигрывание --- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.fullscreenElement) return;
      setSelected(null);
      setFlowStep(null);
      setPlaying(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /* --- Путь запроса --- */
  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(
      () => {
        setFlowStep((s) => {
          const next = (s ?? -1) + 1;
          if (next >= REQUEST_FLOW.length) {
            setPlaying(false);
            return s;
          }
          return next;
        });
      },
      flowStep === null ? 0 : FLOW_INTERVAL,
    );
    return () => clearTimeout(t);
  }, [playing, flowStep]);

  const goStep = (i: number) => {
    setSelected(null);
    if (view !== 'infra') setView('infra');
    setFlowStep(i);
    diagramBox.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };
  const play = () => {
    setSelected(null);
    if (view !== 'infra') setView('infra');
    if (flowStep === null || flowStep >= REQUEST_FLOW.length - 1) setFlowStep(null);
    setPlaying(true);
    diagramBox.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const flow = useMemo(() => {
    if (flowStep === null) return null;
    const visited = new Set(REQUEST_FLOW.slice(0, flowStep + 1).map((s) => s.node));
    return { node: REQUEST_FLOW[flowStep].node, via: REQUEST_FLOW[flowStep].via, visited };
  }, [flowStep]);

  /* --- Что показать в панели --- */
  const drawerItem: DrawerItem | null = useMemo(() => {
    if (!selected) return null;
    if (view === 'layers') {
      const l = [...LAYERS, ...CROSS_CUTTING].find((x) => x.id === selected);
      return l ? { type: 'node', id: l.id, details: l, links: [] } : null;
    }
    const g = GRAPHS[view];
    const byId = (id: string) => g.nodes.find((n) => n.id === id);
    if (selected.startsWith('e:')) {
      const e = g.edges.find((x) => edgeKey(x) === selected.slice(2));
      const from = e && byId(e.from);
      const to = e && byId(e.to);
      if (!e || !from || !to || !e.facts) return null;
      const ref = (n: DiagramNode) => ({ id: n.id, title: n.title, kind: n.kind });
      return {
        type: 'edge',
        from: ref(from),
        to: ref(to),
        label: e.label,
        dashed: e.dashed,
        facts: e.facts,
      };
    }
    const n = byId(selected);
    if (!n) return null;
    const links: LinkRef[] = [];
    g.edges.forEach((e) => {
      const other = e.from === n.id ? byId(e.to) : e.to === n.id ? byId(e.from) : undefined;
      if (!other) return;
      links.push({
        target: e.facts ? `e:${edgeKey(e)}` : other.id,
        title: other.title,
        kind: other.kind,
        direction: e.from === n.id ? 'out' : 'in',
        label: e.label ?? e.facts?.protocol,
      });
    });
    return { type: 'node', id: n.id, details: n, links };
  }, [selected, view]);

  const step = flowStep !== null ? REQUEST_FLOW[flowStep] : null;

  return (
    <Box
      ref={root}
      sx={{
        backgroundColor: fullscreen ? c.bg : undefined,
        overflowY: fullscreen ? 'auto' : undefined,
        p: fullscreen ? 3 : 0,
      }}
    >
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          // Управление слева: открытая справа панель деталей его не перекрывает.
          columnGap: 3,
          rowGap: 1.5,
          mb: 2,
        }}
      >
        <Box>
          <Typography variant="h6" sx={{ fontSize: 20 }}>
            Схема системы
          </Typography>
          <Typography variant="body2" sx={{ color: c.textMuted }}>
            interviewbox.ru: прод-стек из docker-compose.prod.yml
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={view}
            onChange={(_, v: View | null) => v && changeView(v)}
            aria-label="Вид схемы"
          >
            <ToggleButton value="infra">Инфраструктура</ToggleButton>
            <ToggleButton value="layers">Слои бэкенда</ToggleButton>
            <ToggleButton value="data">Данные</ToggleButton>
          </ToggleButtonGroup>
          <Tooltip title={fullscreen ? 'Выйти из полноэкранного режима' : 'На весь экран'}>
            <IconButton
              aria-label={fullscreen ? 'Выйти из полноэкранного режима' : 'На весь экран'}
              onClick={toggleFullscreen}
            >
              {fullscreen ? <FullscreenExit /> : <Fullscreen />}
            </IconButton>
          </Tooltip>
        </Box>
      </Box>

      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 2, mb: 1.5 }}>
        {(Object.keys(KIND_LABEL) as Kind[]).map((k) => {
          const col = kindColors(c, k);
          return (
            <Box
              key={k}
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.75,
                fontSize: 13,
                color: c.textMuted,
              }}
            >
              <Box sx={{ width: 11, height: 11, borderRadius: '3px', backgroundColor: col.fg }} />
              {KIND_LABEL[k]}
            </Box>
          );
        })}
        {view === 'infra' && (
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 0.75,
              fontSize: 13,
              color: c.textMuted,
            }}
          >
            <svg width="24" height="6" aria-hidden>
              <line
                x1="0"
                y1="3"
                x2="24"
                y2="3"
                stroke={c.borderStrong}
                strokeWidth="1.5"
                strokeDasharray="4 4"
              />
            </svg>
            фоновый / по расписанию
          </Box>
        )}
      </Box>
      <Typography sx={{ fontSize: 13.5, color: c.textMuted, mb: 2 }}>{VIEW_HINT[view]}</Typography>

      <Box
        ref={diagramBox}
        sx={{
          border: `1px solid ${c.border}`,
          borderRadius: `${radius.lg}px`,
          backgroundColor: c.bg,
          p: { xs: 1, sm: 1.5 },
          minWidth: 0,
          scrollMarginTop: layout.headerHeight + 16,
        }}
      >
        {view === 'layers' ? (
          <LayersView selected={selected} onSelect={toggle} />
        ) : (
          <Diagram
            key={view}
            {...GRAPHS[view]}
            selected={selected}
            onSelect={toggle}
            flow={view === 'infra' ? flow : null}
            rightInset={drawerItem ? DRAWER_WIDTH : 0}
            toolbarLeft={
              step && view === 'infra' ? (
                <Box
                  role="status"
                  aria-live="polite"
                  sx={{
                    display: 'flex',
                    alignItems: 'baseline',
                    gap: 1.25,
                    flexWrap: 'wrap',
                    px: 1.75,
                    py: 1,
                    borderRadius: `${radius.md}px`,
                    border: `1px solid ${c.accentBorder}`,
                    backgroundColor: c.accentSoft,
                  }}
                >
                  <Typography sx={{ fontFamily: fonts.mono, fontSize: 12, color: c.accent }}>
                    шаг {flowStep! + 1}/{REQUEST_FLOW.length}
                  </Typography>
                  <Typography sx={{ fontWeight: 650, fontSize: 15 }}>{step.title}</Typography>
                  <Typography sx={{ fontSize: 13.5, color: c.textMuted, lineHeight: 1.5 }}>
                    {step.text}
                  </Typography>
                </Box>
              ) : null
            }
            maxHeight={fullscreen ? 'calc(100vh - 360px)' : '80vh'}
            group={
              view === 'infra'
                ? {
                    label: 'сервер · docker network: internal',
                    ids: ['caddy', 'static', 'api', 'db', 'migrations'],
                  }
                : undefined
            }
          />
        )}
      </Box>

      <Box sx={{ mt: 4 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1, mb: 1.5 }}>
          <Typography variant="h6" sx={{ fontSize: 17, mr: 1 }}>
            Путь одного запроса
          </Typography>
          <Button
            size="small"
            variant="contained"
            startIcon={playing ? <Pause /> : <PlayArrow />}
            onClick={() => (playing ? setPlaying(false) : play())}
          >
            {playing ? 'Пауза' : flowStep === null ? 'Проиграть на схеме' : 'Продолжить'}
          </Button>
          <IconButton
            size="small"
            aria-label="Предыдущий шаг"
            disabled={flowStep === null || flowStep === 0}
            onClick={() => {
              setPlaying(false);
              goStep(flowStep! - 1);
            }}
          >
            <SkipPrevious fontSize="small" />
          </IconButton>
          <IconButton
            size="small"
            aria-label="Следующий шаг"
            disabled={flowStep === REQUEST_FLOW.length - 1}
            onClick={() => {
              setPlaying(false);
              goStep(flowStep === null ? 0 : flowStep + 1);
            }}
          >
            <SkipNext fontSize="small" />
          </IconButton>
          {flowStep !== null && (
            <Button
              size="small"
              startIcon={<Replay />}
              onClick={() => {
                setPlaying(false);
                setFlowStep(null);
              }}
            >
              Сбросить
            </Button>
          )}
        </Box>
        <Box
          component="ol"
          sx={{
            listStyle: 'none',
            m: 0,
            p: 0,
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', md: 'repeat(4, 1fr)' },
            gap: 1.5,
          }}
        >
          {REQUEST_FLOW.map((s, i) => {
            const active = flowStep === i;
            const done = flowStep !== null && i < flowStep;
            return (
              <Box component="li" key={s.title}>
                <Box
                  component="button"
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    goStep(i);
                  }}
                  aria-current={active ? 'step' : undefined}
                  sx={{
                    all: 'unset',
                    boxSizing: 'border-box',
                    display: 'block',
                    width: '100%',
                    height: '100%',
                    cursor: 'pointer',
                    p: 1.75,
                    border: `1px solid ${active ? c.accent : c.border}`,
                    boxShadow: active ? `0 0 0 1px ${c.accent}` : 'none',
                    borderRadius: `${radius.lg}px`,
                    backgroundColor: active ? c.accentSoft : c.surface,
                    opacity: done ? 0.7 : 1,
                    transition: 'border-color .15s, background-color .15s',
                    '&:hover': { borderColor: c.accent },
                    '&:focus-visible': { outline: `2px solid ${c.accent}`, outlineOffset: 2 },
                  }}
                >
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.75 }}>
                    <Box
                      sx={{
                        width: 24,
                        height: 24,
                        borderRadius: '50%',
                        display: 'grid',
                        placeItems: 'center',
                        fontSize: 12,
                        fontWeight: 700,
                        backgroundColor: active || done ? c.accent : c.accentSoft,
                        color: active || done ? c.bg : c.accent,
                        flexShrink: 0,
                      }}
                    >
                      {i + 1}
                    </Box>
                    <Typography sx={{ fontWeight: 600, fontSize: 15 }}>{s.title}</Typography>
                    <Typography
                      sx={{
                        ml: 'auto',
                        fontFamily: fonts.mono,
                        fontSize: 11.5,
                        color: c.textMuted,
                      }}
                    >
                      {INFRA_NODES.find((n) => n.id === s.node)?.title.split(' ')[0]}
                    </Typography>
                  </Box>
                  <Typography sx={{ color: c.textMuted, fontSize: 13.5, lineHeight: 1.5 }}>
                    {s.text}
                  </Typography>
                </Box>
              </Box>
            );
          })}
        </Box>
      </Box>

      <DetailsDrawer
        item={drawerItem}
        onClose={() => setSelected(null)}
        onNavigate={navigate}
        tableIds={TABLE_IDS}
        top={fullscreen ? 0 : layout.headerHeight}
      />
    </Box>
  );
};
