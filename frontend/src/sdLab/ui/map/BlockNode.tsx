/**
 * Блок на карте: загрузка, копии, задержка, значки главы и «что внутри» (шарды и реплики БД, брокеры и партиции
 * Kafka, очереди RabbitMQ). Обработчики висят на доске (делегирование по data-атрибутам), блок только рисует.
 */
import { memo } from 'react';
import type { CSSProperties } from 'react';
import { Close } from '@mui/icons-material';
import { plural } from '../../kit';
import type { Analysis, GraphNode, NodeState } from '../../types';
import { fmt, level, ms, pct } from '../format';
import type { UiBlock } from '../labTypes';
import { CAT } from './blockMeta';
import { BlockIcon } from './blockVisual';

const lv = (u: number) => {
  const l = level(u);
  return l === 'ok' ? '' : l;
};

const consumersOf = (r: Analysis, id: string) => {
  const out = new Map<string, NodeState>();
  r.flows.forEach(
    (f) =>
      f.ok &&
      f.path.forEach((x, i) => {
        const nx = f.path[i + 1];
        if (x.id === id && nx) out.set(nx.id, r.nodes[nx.id]);
      }),
  );
  return [...out.values()];
};
const producersOf = (r: Analysis, id: string) =>
  [
    ...new Set(
      r.graph.edges
        .filter((e) => e.to === id && r.nodes[e.from])
        .map((e) => r.nodes[e.from].def.name),
    ),
  ].join(', ') || 'никто';

export const SizePills = ({ b, n }: { b: UiBlock; n: NodeState }) => {
  const c = n.cfg;
  if (b.tune === 'sql' || b.tune === 'kv')
    return (
      <>
        <span className="pill" title="Шарды">
          {c.shards} шард.
        </span>
        {!!n.cluster?.replicas && (
          <span className="pill" title="Реплики для чтения">
            +{String(n.cluster.replicas)} репл.
          </span>
        )}
        {c.near === 'on' && (
          <span className="pill" title="Локальный кэш в сервисе">
            L1
          </span>
        )}
      </>
    );
  if (b.tune === 'kafka')
    return (
      <span className="pill" title="Брокеры, партиции и репликация">
        {c.brokers} брок. · {c.partitions} парт. · RF{String(n.cluster?.rf)}
      </span>
    );
  if (b.tune === 'cell')
    return (
      <>
        <span className="pill" title="Полных копий системы">
          {c.cells} яч.
        </span>
        <span className="pill" title="Копий роутера">
          ×{n.rep}
        </span>
      </>
    );
  if (b.tune === 'rabbit')
    return (
      <span className="pill" title="Очереди и их тип">
        {c.queues} очер. · {c.qtype}
      </span>
    );
  return (
    <span className="pill" title={`${b.repLabel || 'Реплик'}, подбираются сами`}>
      ×{n.rep}
    </span>
  );
};

const Cluster = ({ b, n, r }: { b: UiBlock; n: NodeState; r: Analysis }) => {
  const c = n.cluster as Record<string, unknown> | undefined;
  if (!c) return null;
  if (b.tune === 'sql' || b.tune === 'kv') {
    const shards = (c.shards as { share: number; pU: number; rU: number }[]) || [];
    const R = (c.replicas as number) || 0,
      S = shards.length;
    if (S < 2 && !R) return null;
    const even = shards.every((x) => Math.abs(x.share - 1 / S) < 1e-9),
      show = S > 8 ? shards.slice(0, 7) : shards;
    return (
      <div className="cl">
        {S > 1 && (
          <div className="clr">
            🧭 Роутер{c.key ? `: по ${String(c.key)}` : ''}
            {!even && (
              <>
                {' · '}
                <b className="warn">перекос</b>
              </>
            )}
          </div>
        )}
        <div className="shs">
          {show.map((x, i) => (
            <div
              className="shd"
              key={i}
              title={`Шард ${i + 1}: ${pct(x.share)} данных и запросов. Primary ${pct(x.pU)}${R ? `, реплики по ${pct(x.rU)}` : ''}`}
            >
              {S > 1 && (
                <span className="shn">
                  S{i + 1}
                  {even ? '' : ' · ' + pct(x.share)}
                </span>
              )}
              <span className={`pp ${lv(x.pU)}`}>P {pct(x.pU)}</span>
              {!!R && (
                <>
                  <span
                    className="rl"
                    title={`${c.sync === 'sync' ? 'Синхронная' : 'Асинхронная'} репликация primary → реплики`}
                  >
                    {c.sync === 'sync' ? '⇊' : '⇣'}
                  </span>
                  <span className="rs">
                    {Array.from({ length: R }, (_, k) => (
                      <i key={k} className={lv(x.rU)} />
                    ))}
                  </span>
                </>
              )}
            </div>
          ))}
          {S > 8 && <div className="shd more">+{S - 7}</div>}
        </div>
        <div className="clk">
          <span>✍️ запись → P</span>
          <span>👁 чтение → {R ? 'P и R' : 'P'}</span>
        </div>
      </div>
    );
  }
  if (b.tune === 'kafka') {
    const B = c.brokers as number,
      P = c.partitions as number,
      rf = c.rf as number;
    const on = (k: number) =>
      Array.from({ length: P }, (_, p) => p).filter((p) => (k - (p % B) + B) % B < rf);
    const cons = consumersOf(r, n.id);
    return (
      <div className="cl">
        <div className="clr">
          ✍️ {producersOf(r, n.id)} → топик, {P} парт.
        </div>
        {P > 24 ? (
          <div className="clr">
            {plural(B, 'брокер', 'брокера', 'брокеров')}, около {Math.ceil(P / B)} партиций-лидеров
            на каждом
          </div>
        ) : (
          <div className="brs">
            {Array.from({ length: Math.min(B, 8) }, (_, k) => {
              const all = on(k),
                lead = all.filter((p) => p % B === k);
              return (
                <div
                  className="br"
                  key={k}
                  title={`Брокер ${k + 1}: лидер для ${lead.length} партиций, копии ещё ${all.length - lead.length}`}
                >
                  <span className="shn">B{k + 1}</span>
                  <span className="pts">
                    {lead.slice(0, 6).map((p) => (
                      <i className="ld" key={p}>
                        P{p}
                      </i>
                    ))}
                    {lead.length > 6 && <i>+{lead.length - 6}</i>}
                  </span>
                  {all.length > lead.length && <small>+{all.length - lead.length} коп.</small>}
                </div>
              );
            })}
            {B > 8 && (
              <div className="br more">+{plural(B - 8, 'брокер', 'брокера', 'брокеров')}</div>
            )}
          </div>
        )}
        <div className="clk">
          {cons.length ? (
            cons.map((x) =>
              x.def.cache ? (
                <span key={x.id}>📥 {x.def.name}: CDC</span>
              ) : (
                <span key={x.id}>
                  👥 {x.def.name}: {x.rep} потреб.,{' '}
                  {x.rep >= P ? 'по 1 партиции' : `по ${Math.ceil(P / x.rep)} парт.`}
                  {(x.want || 0) > P ? `; нужно ${x.want}, но лишним не досталось бы партиций` : ''}
                </span>
              ),
            )
          ) : (
            <span>👥 потребителей нет</span>
          )}
          <span>
            RF {rf}: лидер + {rf - 1} коп.
          </span>
        </div>
      </div>
    );
  }
  if (b.tune === 'rabbit') {
    const cons = consumersOf(r, n.id),
      Q = c.queues as number;
    return (
      <div className="cl">
        <div className="clr">✍️ {producersOf(r, n.id)} → exchange</div>
        <div className="qs">
          {Array.from({ length: Q }, (_, i) => (
            <i key={i} className={`q ${lv(n.util)}`} title={`Очередь ${i + 1}: ${pct(n.util)}`}>
              q{i + 1} {pct(n.util)}
            </i>
          ))}
        </div>
        <div className="clk">
          {cons.length ? (
            cons.map((x) => (
              <span key={x.id}>
                👥 {x.def.name}: {x.rep} конкурируют
              </span>
            ))
          ) : (
            <span>👥 потребителей нет</span>
          )}
          <span>
            {String(c.qtype)} · prefetch {String(c.prefetch)}
          </span>
        </div>
      </div>
    );
  }
  return null;
};

const hasCluster = (b: UiBlock, n: NodeState) => {
  const c = n.cluster as Record<string, unknown> | undefined;
  if (!c) return false;
  if (b.tune === 'sql' || b.tune === 'kv')
    return ((c.shards as unknown[]) || []).length > 1 || !!c.replicas;
  return b.tune === 'kafka' || b.tune === 'rabbit';
};

interface Props {
  g: GraphNode;
  n: NodeState;
  r: Analysis;
  unit: string;
  color: string;
  selected: boolean;
  hot: boolean;
  mark: 'can' | 'cant' | null;
  dragging: boolean;
  hidePorts?: boolean;
}

const BlockNodeBase = ({ g, n, r, unit, color, selected, hot, mark, dragging }: Props) => {
  const b = n.def as UiBlock;
  const wide = hasCluster(b, n);
  const cls = [
    'sdn',
    b.extra && 'exp',
    wide && 'wide',
    hot && 'hot',
    !n.load && b.cap ? 'idle' : '',
    selected && 'sel',
    mark,
    dragging && 'drag',
  ]
    .filter(Boolean)
    .join(' ');
  const total = Object.values(n.flows).reduce((s, v) => s + v, 0);
  return (
    <div
      className={cls}
      data-id={g.id}
      tabIndex={0}
      role="group"
      aria-label={`${b.name}${b.cap ? `, загрузка ${pct(n.util)}` : ''}. Enter открывает детали, стрелки двигают блок`}
      style={{ left: g.x, top: g.y, '--c': color } as CSSProperties}
    >
      <div className="nh">
        <span className="ni">
          <BlockIcon b={b} />
        </span>
        <span className="nt">
          <b>{b.name}</b>
          <small>
            {CAT[b.cat] || ''}
            {b.extra ? ' · эксперимент' : ''}
          </small>
        </span>
        <button
          className="nx"
          data-del
          type="button"
          aria-label={`Удалить ${b.name}`}
          title="Удалить (Delete)"
        >
          <Close sx={{ fontSize: 14 }} />
        </button>
      </div>
      {b.cap ? (
        <>
          <div className="meter">
            <i className={lv(n.util)} style={{ width: `${Math.min(100, n.util * 100)}%` }} />
          </div>
          <div className="nmx">
            <span>
              {fmt(n.load)} {unit}
            </span>
            <b className={lv(n.util)}>{pct(n.util)}</b>
          </div>
          <div className="nf">
            <SizePills b={b} n={n} />
            <span className="pill">{ms((b.lat || 0) * n.q)}</span>
            {n.badges.map((x, i) => (
              <span className="pill bd" key={i} title={x.title}>
                {x.icon}
              </span>
            ))}
          </div>
        </>
      ) : (
        <div className="nf">
          <span className="pill">
            {fmt(total)} {unit}
          </span>
        </div>
      )}
      {wide && <Cluster b={b} n={n} r={r} />}
      {n.why && (
        <div className={`nwhy ${n.why.kind}`}>
          {n.why.kind === 'useless'
            ? '💤 Не нужен в этой главе'
            : n.why.kind === 'dup'
              ? '💤 Лишний дубль'
              : '🔌 Не подключён'}
        </div>
      )}
      <button
        className="port"
        data-port
        type="button"
        aria-label={`Провести стрелку от «${b.name}»`}
        title="Потяни к другому блоку"
      >
        +
      </button>
    </div>
  );
};

/** Пересобирается, только когда изменились его координаты, расчёт или выделение. */
export const BlockNode = memo(BlockNodeBase);
