/**
 * Движок «карты»: по графу блоков и стрелок прокладывает потоки запросов, считает нагрузку, реплики, задержку.
 * Не зависит от DOM. Модель учебная: числа правдоподобные, но не измерения.
 *
 * Порт public/sd-lab/lab/engine.js один в один (поведение и тексты); эквивалентность проверяет
 * src/sdLab/__tests__/equivalence.test.ts. Пока iframe-версия жива, правки движка вносятся в оба файла.
 */
import { plural } from './kit';
import { LBALG, PREFETCH, SIZES, TARGET, TUNE, numOpts, optsOf, sizable, tuneOf } from './tune';
import type {
  AddBlockResult,
  AdaptResult,
  Analysis,
  AnalyzeCtx,
  BlockDef,
  BlockType,
  Cfg,
  ChainStep,
  Deep,
  Derived,
  FlowResult,
  Graph,
  GraphNode,
  IdleWhy,
  Inputs,
  Lab,
  Metrics,
  NodeState,
  ReferenceStage,
  SizeResult,
  TuneKind,
  Warning,
} from './types';

export { TUNE, optsOf, tuneOf, TARGET, sizable };

type AdaptAdd = Extract<NonNullable<ReferenceStage['adapt']>[number], { add: BlockType }>;
type AdaptReplace = Extract<NonNullable<ReferenceStage['adapt']>[number], { replace: BlockType }>;

const queue = (u: number) => (u >= 0.95 ? 12 : Math.min(12, 1 + (0.5 * u * u) / (1 - u)));
/** Шаг цепочки (или список типов) как массив: `[].concat(spec)` из engine.js. */
const arr = (spec: ChainStep): BlockType[] => ([] as BlockType[]).concat(spec);
const has = (spec: ChainStep, t: BlockType) => arr(spec).includes(t);
// «в 22 раза», но «в 25 раз» и «в 12 раз»
const times = (k: number) => (k % 10 >= 2 && k % 10 <= 4 && (k % 100 < 12 || k % 100 > 14) ? 'раза' : 'раз');
const rps = (v: number) => (v >= 10 ? Math.round(v).toLocaleString('ru-RU') : String(+v.toFixed(1)).replace('.', ','));

// absorb бывает функцией от оценки и настроек: доля, которую забирает виртуальная очередь, зависит от потока.
const absorbOf = (def: BlockDef, d: Derived, cfg?: Cfg) =>
  (typeof def.absorb === 'function' ? def.absorb(d, cfg || tuneOf(def)) : def.absorb) || ({} as Record<string, number>);

export function analyze(lab: Lab, graph: Graph, inputs: Inputs, deep: Deep, stage: string): Analysis {
  const d = lab.derive(inputs, deep),
    U = lab.unit || 'rps'; // в чём глава меряет поток: запросы, события, строки
  const nodes: Record<string, NodeState> = {},
    out: Record<string, string[]> = {},
    edgeLoad: Record<string, Record<string, number>> = {};
  graph.nodes.forEach((n) => {
    const def = lab.blocks[n.type];
    if (!def) return;
    nodes[n.id] = { id: n.id, type: n.type, def, cfg: tuneOf(def, n.cfg), load: 0, wload: 0, flows: {}, capMult: 1, maxRep: def.maxRep || 1, badges: [] } as unknown as NodeState; // rep, util, q появятся ниже, после model(ctx), как в engine.js
    out[n.id] = [];
  });
  graph.edges.forEach((e) => nodes[e.from] && nodes[e.to] && out[e.from].push(e.to));

  // Поток идёт по цепочке типов блоков, каждый шаг это прямая стрелка.
  // Блок с absorb (кэш, CDN, rate limiter) висит сбоку: если от текущего узла есть стрелка к нему,
  // он забирает свою долю запросов этого потока (кэш только перед походом в БД: at: 'db').
  const flows = lab.flows.map((f) => {
    const r: FlowResult = { id: f.id, label: f.label, color: f.color, optional: !!f.optional, rate: f.rate(d), ok: true, path: [], steps: [], missing: null, extraLat: 0, lat: 0 };
    // Нагрузку применяем в конце: недостроенный обязательный поток всё равно виден на карте,
    // а недостроенный необязательный (например, Kafka без потребителей) ничего не нагружает.
    const ops: (() => void)[] = [];
    // p: доля потока, дошедшая сюда; s: делитель ячеек, он уменьшает нагрузку, но не задержку.
    // lp: вес узла в средней задержке. Кэш отвечает сам, поэтому за ним вес падает вместе с p. Шлюз (def.gate:
    // виртуальная очередь, rate limiter) не отвечает, а задерживает или отказывает: прошедшие запросы идут весь путь.
    const touch = (n: NodeState, p: number, s = 1, lp = p) =>
      ops.push(() => {
        const l = r.rate * p * s;
        r.steps.push({ id: n.id });
        n.load += l;
        if (f.write) n.wload += l;
        n.flows[f.id] = (n.flows[f.id] || 0) + l;
        r.path.push({ id: n.id, p, lp });
      });
    const edge = (a: string, b: string, p: number, s = 1) =>
      ops.push(() => {
        const k = a + '>' + b;
        (edgeLoad[k] = edgeLoad[k] || {})[f.id] = r.rate * p * s;
        r.steps.push({ k, v: r.rate * p * s });
      });
    // Начало потока: из блоков нужного типа берём тот, у которого есть стрелка к следующему шагу (блок-замена мог оставить старый без стрелок).
    const starts = Object.values(nodes).filter((n) => has(f.chain[0], n.type));
    const first = starts.find((n) => f.chain.length < 2 || out[n.id].some((id) => has(f.chain[1], nodes[id].type) || nodes[id].def.via)) || starts[0];
    if (!first) {
      r.ok = false;
      r.missing = [null, f.chain[0]];
      return r;
    }
    let cur: NodeState = first;
    let p = 1,
      lp = 1,
      sc = 1;
    const used = new Set<string>();
    // side: поток идёт от блока, но не нагружает его (логи и метрики Gateway отправляет агент рядом с ним).
    if (f.side) {
      const c0 = cur;
      ops.push(() => r.path.push({ id: c0.id, p: 1, lp: 0 }));
    } else touch(cur, p);
    for (let i = 1; i < f.chain.length; i++) {
      let nextId = out[cur.id].find((id) => has(f.chain[i], nodes[id].type));
      // Прозрачные блоки (via: роутер ячеек, балансировщик) стоят между шагами цепочки, их может быть несколько подряд.
      const vias: string[] = [];
      for (let at = cur.id; !nextId; ) {
        const v = out[at].find((id) => nodes[id].def.via && !vias.includes(id));
        if (!v) break;
        vias.push(v);
        nextId = out[v].find((id) => has(f.chain[i], nodes[id].type));
        at = v;
      }
      if (!nextId) {
        r.ok = false;
        r.missing = [vias.length ? nodes[vias[vias.length - 1]].type : cur.type, f.chain[i]];
        break;
      }
      const nx = nodes[nextId];
      // Порядок обращения к кэшам задаёт не порядок стрелок, а скорость: сначала самый быстрый (L1), потом остальные.
      out[cur.id]
        .slice()
        .sort((x, y) => (nodes[x].def.lat || 0) - (nodes[y].def.lat || 0) || (x < y ? -1 : 1))
        .forEach((id) => {
          const a = nodes[id],
            h = absorbOf(a.def, d, a.cfg)[f.id];
          if (!h || used.has(id) || (a.def.at === 'db' && !nx.def.db)) return;
          used.add(id);
          edge(cur.id, id, p, sc);
          touch(a, p, sc, lp);
          p *= 1 - h;
          if (!a.def.gate) lp *= 1 - h;
          if (a.def.cache) r.cached = true;
        });
      vias.forEach((v) => {
        edge(cur.id, v, p, sc);
        touch(nodes[v], p, sc, lp);
        cur = nodes[v];
        if (cur.def.tune === 'cell') sc /= cur.cfg.cells as number;
      });
      edge(cur.id, nextId, p, sc);
      touch(nx, p, sc, lp);
      cur = nx;
    }
    if (r.ok || !r.optional) ops.forEach((op) => op());
    return r;
  });

  // Всё, что за роутером ячеек, показано для одной ячейки, а стоит N раз.
  Object.values(nodes)
    .filter((c) => c.def.tune === 'cell')
    .forEach((c) => {
      const seen = new Set<string>(),
        todo = out[c.id].slice();
      while (todo.length) {
        const id = todo.pop() as string;
        if (seen.has(id)) continue;
        seen.add(id);
        nodes[id].cells = c.cfg.cells as number;
        todo.push(...out[id]);
      }
    });
  const shed = Object.values(nodes).some((n) => n.def.tune === 'gw' && n.cfg.shed === 'on');
  const ctx: AnalyzeCtx = {
    d,
    deep,
    stage,
    graph,
    nodes,
    flows,
    out,
    edgeLoad,
    cx: 0,
    cost: 0,
    metrics: {},
    warnings: [],
    warn: (lvl: Warning['lvl'], text: string) => ctx.warnings.push({ lvl, text }),
  };
  const names = (spec: ChainStep) =>
    arr(spec)
      .map((t) => lab.blocks[t].name)
      .join(' или ');
  flows.forEach((f) => {
    if (f.ok || f.optional) return;
    const [from, to] = f.missing as [BlockType | null, ChainStep];
    ctx.warn('bad', from ? `«${f.label}» не доходит: нужна стрелка ${lab.blocks[from].name} → ${names(to)}.` : `«${f.label}» не начинается: добавь блок «${names(to)}».`);
  });
  // Потребители брокеров: за Kafka в группе не больше потребителей, чем партиций; у RabbitMQ темп задаёт prefetch.
  flows.forEach(
    (f) =>
      f.ok &&
      f.path.forEach((x, i) => {
        const b = nodes[x.id],
          nx = f.path[i + 1] && nodes[f.path[i + 1].id];
        if (!nx || nx.def.db || nx.def.cache) return;
        if (b.def.tune === 'kafka') {
          nx.maxRep = Math.min(nx.maxRep, b.cfg.partitions as number);
          nx.consumerOf = b;
        }
        if (b.def.tune === 'rabbit') {
          nx.capMult = PREFETCH[b.cfg.prefetch as number] || 1;
          nx.consumerOf = b;
        }
        if (b.def.tune === 'lb') {
          nx.capMult = LBALG[b.cfg.alg as string] || 1;
          nx.lbBy = b;
        }
      }),
  );
  Object.values(nodes).forEach((n) => {
    if (n.def.tune === 'lb' && n.cfg.layer === 'l7') {
      n.capMult = 0.4;
      n.latAdd = 1;
    }
  });
  if (lab.model) lab.model(ctx);

  Object.values(nodes).forEach((n) => {
    if (!Object.keys(n.flows).length) n.why = idleWhy(lab, nodes, flows, n, d);
  });

  let maxU = 0,
    bottleneck: NodeState | null = null,
    bgU = 0;
  Object.values(nodes).forEach((n) => {
    const def = n.def;
    ctx.cx += def.cx || 0;
    n.rep = 1;
    n.util = 0;
    n.q = 1;
    if (!def.cap) return;
    const cost0 = ctx.cost;
    const cap = def.cap * n.capMult,
      c = n.cfg,
      W = n.wload,
      Rd = n.load - n.wload;
    if (def.tune === 'sql') {
      // Размер задаёт ученик. Запись идёт только в primary своего шарда, чтения делятся между primary и репликами.
      // Неровный ключ шардирования (skew) отдаёт горячему шарду больше своей доли, считаем по нему.
      // Глава может задать долю горячего ключа узлу в model (n.hotKey): горячий счёт кошелька живёт в одном шарде.
      const s = c.shards as number,
        R = c.replicas as number,
        key = s > 1 && def.shardKeys && def.shardKeys.find((k) => k.v === c.shardKey);
      const hot = s > 1 ? Math.max(1 / s, n.hotKey !== undefined ? n.hotKey : (key && key.skew) || 0) : 1,
        one = cap * (c.partition !== 'none' ? 1.2 : 1);
      const part = (sh: number) => ({ share: sh, pU: ((Rd * sh) / (1 + R) + W * sh) / one, rU: R ? (Rd * sh) / (1 + R) / one : 0 });
      n.rep = s;
      n.util = part(hot).pU;
      n.capTotal = n.util ? n.load / n.util : one * s;
      n.cluster = { shards: [hot].concat(new Array<number>(s - 1).fill(s > 1 ? (1 - hot) / (s - 1) : 0)).map(part), replicas: R, key: key && key.label, sync: c.sync };
      n.explain = [
        `Запись ${rps(W)} ${U} идёт только в primary${s > 1 ? ' своего шарда' : ''}: реплики её не снимают.`,
        R ? `Чтение ${rps(Rd)} ${U} делится между primary и ${R} репл.: на каждую копию ${rps((Rd * hot) / (1 + R))} ${U}.` : `Чтение ${rps(Rd)} ${U} тоже идёт в primary: реплик нет.`,
        s > 1
          ? hot > 1 / s + 1e-9
            ? `${key && n.hotKey === undefined ? `Ключ «${key.label}» неровный` : 'Горячий ключ'}: горячий шард получает ${Math.round(hot * 100)}% запросов вместо ${Math.round(100 / s)}%.`
            : `Каждый из ${s} шардов хранит 1/${s} данных и получает 1/${s} запросов.`
          : 'Шард один: весь объём и вся запись на одном primary.',
      ];
      if (n.util > 0.9) {
        const wr = W * hot >= (Rd * hot) / (1 + R);
        n.limit = wr ? 'запись в primary' : 'чтения';
        const sMax = Math.max(...numOpts('sql', 'shards', def));
        n.need = wr
          ? s < sMax
            ? `больше шардов${hot > 1 / s + 1e-9 ? ' и ровный ключ шардирования' : ''}`
            : `предел модели (${plural(sMax, 'шард', 'шарда', 'шардов')}): нужна другая модель данных или очередь записи`
          : R < 5
            ? 'кэш перед БД или больше реплик'
            : 'кэш перед БД: реплик уже 5';
      }
      ctx.cost += (def.cost || 0) * s * (1 + 0.6 * R);
      ctx.cx += (s > 1 ? 1 + 0.3 * Math.log2(s) : 0) + 0.2 * R + (c.partition !== 'none' ? 0.5 : 0);
    } else if (def.tune === 'kv') {
      // Ключ по хэшу живёт в одном шарде: шарды делят ключи, но не один горячий ключ (популярный отель в распродажу).
      // Его чтения делят только реплики шарда и локальный кэш в сервисе.
      // Глава может задать долю горячего ключа узлу в model (n.hotKey): весь рейтинг в одном sorted set это один ключ, и L1 его запись не делит.
      const s = c.shards as number,
        R = def.noRepl ? 0 : (c.replicas as number),
        near = c.near === 'on',
        f = near ? 0.4 : 1,
        hk = n.hotKey !== undefined ? n.hotKey : (def.hotKey || 0.04) * (near ? 0.25 : 1);
      const hot = Math.max(1 / s, hk),
        Rd2 = Rd * f;
      const part = (sh: number) => ({ share: sh, pU: ((Rd2 * sh) / (1 + R) + W * sh) / cap, rU: R ? (Rd2 * sh) / (1 + R) / cap : 0 });
      n.rep = s * (1 + R);
      n.util = part(hot).pU;
      n.capTotal = n.util ? n.load / n.util : cap * s;
      n.cluster = { shards: [hot].concat(new Array<number>(s - 1).fill(s > 1 ? (1 - hot) / (s - 1) : 0)).map(part), replicas: R, key: hot > 1 / s + 1e-9 ? 'горячий ключ' : s > 1 && 'хэш-слот ключа', sync: 'async' };
      n.explain = [
        near ? `Локальный кэш в копиях сервиса отвечает на 60% чтений: до кэша доходит ${rps(Rd2)} ${U} из ${rps(Rd)}.` : `Все ${rps(Rd)} ${U} чтений идут в общий кэш: локального кэша в сервисе нет.`,
        hot > 1 / s + 1e-9
          ? `Самый популярный ключ берёт ${Math.round(hk * 100)}% чтений и живёт в одном шарде: этот шард загружен сильнее, и новые шарды его не разгрузят.`
          : s > 1
            ? `Ключи делятся по ${s} шардам, каждый держит 1/${s} чтений.`
            : 'Шард один: все ключи на одном мастере.',
        R ? `Чтения шарда делятся между мастером и ${R} репл.: одна копия держит около ${rps(cap)} ${U}.` : `Реплик нет${def.noRepl ? ' (Memcached их не умеет)' : ''}: все чтения шарда на одной машине, около ${rps(cap)} ${U}.`,
      ];
      if (n.util > 0.9) {
        const hotBound = hot > 1 / s + 1e-9;
        n.limit = hotBound ? 'горячий ключ в одном шарде' : 'шарды';
        n.need =
          !hotBound && s < Math.max(...numOpts('kv', 'shards', def))
            ? 'больше шардов'
            : R < 2 && !def.noRepl
              ? 'реплики шарда для чтения'
              : !near
                ? 'локальный кэш в сервисе (L1)'
                : def.hotFix || 'дробить горячий ключ на копии (key#1…#N)';
      }
      ctx.cost += (def.cost || 0) * s * (1 + R);
      ctx.cx += (s > 1 ? 0.5 + 0.2 * Math.log2(s) : 0) + 0.2 * R + (near ? 1 : 0);
    } else if (def.tune === 'kafka') {
      // Предел дают партиции (параллелизм) и диски брокеров: каждое событие пишется RF раз.
      // acks=all ждёт копии на других брокерах: событие подтверждается позже (+5 мс), партиция пропускает меньше.
      const brokers = c.brokers as number,
        partitions = c.partitions as number,
        cfgRf = c.rf as number;
      const rf = Math.min(cfgRf, brokers),
        pcap = cap * partitions * (c.acks === '1' ? 1.2 : 1),
        bcap = ((def.brokerCap || 20000) * brokers) / rf;
      n.rep = partitions;
      n.capTotal = Math.min(pcap, bcap);
      n.util = n.load / n.capTotal;
      n.cluster = { brokers, partitions, rf };
      n.explain = [
        `Поток ${rps(n.load)} ${U} делится по ${partitions} партициям, одна партиция ≈ ${rps(cap)} ${U}.`,
        `Каждое событие пишется на ${rf} брокер${rf === 1 ? '' : 'а'}: ${brokers} брокер${brokers === 1 ? '' : brokers < 5 ? 'а' : 'ов'} вместе принимают ${rps(bcap)} ${U}.`,
      ];
      n.latAdd = c.acks === 'all' && rf > 1 ? 5 : 0;
      if (cfgRf > brokers) ctx.warn('bad', `Kafka: RF=${cfgRf} при ${brokers} брокер${brokers === 1 ? 'е' : 'ах'} невозможен, копий будет только ${rf}.`);
      if (n.util > 0.9) {
        n.limit = pcap <= bcap ? 'партиции' : 'диски брокеров';
        n.need = pcap <= bcap ? 'больше партиций' : 'больше брокеров';
      }
      ctx.cost += (def.cost || 0) * (brokers / 3) * (0.7 + 0.1 * rf);
      ctx.cx += brokers > 3 ? 0.5 : 0;
    } else if (def.tune === 'rabbit') {
      const queues = c.queues as number,
        qc = cap * (c.qtype === 'quorum' ? 0.5 : 1);
      n.rep = queues;
      n.capTotal = qc * queues;
      n.util = n.load / n.capTotal;
      n.cluster = { queues, qtype: c.qtype, prefetch: c.prefetch };
      n.explain = [`Exchange раскладывает ${rps(n.load)} ${U} по ${queues} очеред${queues === 1 ? 'и' : 'ям'}. Одна очередь ≈ ${rps(qc)} ${U}${c.qtype === 'quorum' ? ': quorum реплицирует каждое сообщение, поэтому вдвое медленнее' : ''}.`];
      if (n.util > 0.9) {
        n.limit = 'очереди';
        n.need = queues < 8 ? 'больше очередей' : 'Kafka: у неё параллелизм выше';
      }
      ctx.cost += (def.cost || 0) * (c.qtype === 'quorum' ? 1.5 : 1) * (1 + 0.1 * (queues - 1));
    } else {
      const want = (n.want = Math.ceil(n.load / (cap * TARGET)));
      // minRep: копий нужно не меньше по другой причине, чем запросы (узлы данных считают по объёму дисков).
      // Глава может урезать maxRep в model и назвать причину (n.limitWhy, n.needWhy): горячий счёт не делится по партициям.
      n.rep = Math.max(1, n.minRep || 1, Math.min(n.maxRep, want));
      n.capTotal = cap * n.rep;
      n.util = n.load / n.capTotal;
      const P = n.consumerOf && n.consumerOf.def.tune === 'kafka' && n.consumerOf.cfg.partitions;
      const explain: string[] = n.load ? [`${rps(n.load)} ${U} ÷ ${rps(cap)} ${U} на копию: копий ${n.rep}${want > n.rep ? `, а нужно ${want}` : n.rep > want ? `, по запросам хватило бы ${want}` : ', загрузка около 70%'}.`] : [];
      n.explain = explain;
      if (n.minRepWhy && n.rep > want) explain.push(n.minRepWhy);
      if (def.tune === 'lb') explain.push(n.cfg.layer === 'l7' ? 'L7 разбирает HTTP и снимает TLS: копия держит в 2,5 раза меньше запросов, чем L4, и добавляет 1 мс.' : 'L4 только пересылает TCP-соединения: копия держит очень много запросов.');
      if (n.lbBy) {
        const algName: Record<string, string> = { rr: 'round robin', least: 'least connections', hash: 'IP hash' };
        explain.push(`Перед блоком балансировщик (${algName[n.lbBy.cfg.alg as string]}): копии загружены ${n.capMult < 1 ? `неровно, полезно ${Math.round(n.capMult * 100)}% их мощности` : 'ровно'}.`);
      }
      if (P) explain.push(`Читает из Kafka: в группе потребителей не больше, чем партиций (${P}).`);
      if (n.consumerOf && n.consumerOf.def.tune === 'rabbit') explain.push(`Читает из RabbitMQ: потребители конкурируют за очередь, их число не ограничено. Prefetch ${n.consumerOf.cfg.prefetch} даёт ${Math.round(n.capMult * 100)}% скорости.`);
      if (n.util > 0.9) {
        n.limit = n.limitWhy || (P ? `потребителей не больше, чем партиций (${P})` : `предел модели: ${plural(n.maxRep, 'копия', 'копии', 'копий')}`);
        n.need = n.needWhy || def.overload || lab.overload || 'снять нагрузку раньше (кэш, CDN, rate limiter) или делить систему по регионам, в модели этого нет';
      }
      ctx.cost += (def.cost || 0) * n.rep;
      if (n.rep > 1 && (def.db || def.cache)) ctx.cx += 0.3 * Math.log2(n.rep); // stateless-реплики почти бесплатны по сложности
    }
    if (n.cells !== undefined && n.cells > 1) {
      ctx.cost = cost0 + (ctx.cost - cost0) * n.cells;
      (n.explain as string[]).push(`Показана одна ячейка из ${n.cells}: в каждой своя такая же копия блока, платим за ${n.cells}.`);
    }
    // С load shedding лишнее сразу получает отказ, очередь не копится.
    n.q = queue(shed ? Math.min(n.util, 0.8) : n.util);
    // Фоновые узлы (только необязательные асинхронные потоки) не решают, выдерживает ли система запросы пользователя:
    // их перегрузка это растущая очередь и задержка доставки, а не отказ брони.
    n.bg = Object.keys(n.flows).length > 0 && Object.keys(n.flows).every((id) => (flows.find((f) => f.id === id) as FlowResult).optional);
    if (n.bg) {
      if (n.util > bgU) bgU = n.util;
      if (n.util > 1) ctx.warn('warn', `Фоновая обработка в «${def.name}» не успевает: очередь растёт на ${rps(n.load - (n.capTotal as number))} событий/с, доставка отстаёт всё сильнее. ${lab.bgNote} Упёрся: ${n.limit}. Нужно: ${n.need}.`);
      return;
    }
    if (n.util > maxU) {
      maxU = n.util;
      bottleneck = n;
    }
    if (n.util > 1) ctx.warn('bad', `«${def.name}» перегружен: ${n.util < 10 ? Math.round(n.util * 100) + '%' : `в ${Math.round(n.util)} ${times(Math.round(n.util))} сверх мощности`}. Упёрся: ${n.limit}. Нужно: ${n.need}.`);
    else if (!n.load && n.why) ctx.warn(n.why.kind === 'useless' ? 'info' : 'warn', `«${def.name}» простаивает. ${n.why.text}`);
  });
  // Сколько реально проходит по стрелке: перегруженный блок пропускает только свою мощность (1 / загрузка),
  // остальное отваливается по таймауту. Дальше по цепочке идёт уже урезанный поток, поэтому берём минимум по пути.
  // С load shedding перегруженный блок сначала отдаёт мощность записи (бронь, оплата), остальным что останется.
  const edgePass: Record<string, Record<string, number>> = {},
    wr = new Set(lab.flows.filter((f) => f.write).map((f) => f.id));
  const passAt = (n: NodeState, f: FlowResult) => {
    if (!(n.util > 1)) return 1;
    if (!shed) return 1 / n.util;
    const C = n.load / n.util,
      Lc = Object.keys(n.flows)
        .filter((id) => wr.has(id))
        .reduce((s, id) => s + n.flows[id], 0);
    return wr.has(f.id) ? Math.min(1, C / Lc) : Math.max(0, C - Lc) / (n.load - Lc);
  };
  flows.forEach((f) => {
    let pass = 1;
    f.steps.forEach((x) => {
      const id = 'id' in x ? x.id : undefined;
      if (id) pass = Math.min(pass, passAt(nodes[id], f));
      else {
        const { k, v } = x as { k: string; v: number };
        (edgePass[k] = edgePass[k] || {})[f.id] = v * pass;
      }
    });
    f.pass = pass;
  });
  flows.forEach((f) => {
    f.lat = f.extraLat + f.path.reduce((s, x) => s + ((nodes[x.id].def.lat || 0) + (nodes[x.id].latAdd || 0)) * nodes[x.id].q * x.lp, 0);
  });
  if (lab.rules) lab.rules(ctx);

  // served считается только для достроенной схемы: недостроенная не «выдерживает 100%», у неё нет ответа на часть запросов.
  const routed = Object.keys(nodes).length > 0 && flows.every((f) => f.ok || f.optional);
  const m: Metrics = Object.assign({ maxU, bottleneck, bgU, routed, served: !routed ? 0 : maxU > 1 ? 1 / maxU : 1, cost: ctx.cost, cx: ctx.cx }, ctx.metrics);
  return { d, graph, nodes, flows, edgeLoad, edgePass, warnings: ctx.warnings, m };
}

/**
 * Почему через блок не идёт ни один поток. kind: off (не подключён: не хватает стрелки),
 * dup (такой блок уже работает), useless (блок не участвует в потоках главы, это не поломка).
 */
export function idleWhy(lab: Lab, nodes: Record<string, NodeState>, flows: FlowResult[], n: NodeState, d: Derived): IdleWhy {
  const def = n.def,
    name = (t: BlockType) => lab.blocks[t].name,
    names = (spec: ChainStep) => arr(spec).map(name).join(' или ');
  if (Object.values(nodes).some((o) => o !== n && o.type === n.type && Object.keys(o.flows).length))
    return { kind: 'dup', text: `Такой блок уже есть, и потоки идут через него. Второй ничего не получает: убери его.` };
  if (def.via) return { kind: 'off', text: `Не подключён: нужны стрелки ${(def.links || []).map(([a, b]) => (a === 'self' ? `${def.name} → ${names(b)}` : `${names(a)} → ${def.name}`)).join(' и ')}.` };
  const ab = def.absorb && (typeof def.absorb === 'function' ? def.absorb(d, Object.assign(tuneOf(def), { admit: 0 })) : def.absorb);
  const absorbs = lab.flows.filter((f) => ab && ab[f.id]);
  if (absorbs.length) {
    const from = (def.links || []).filter(([a]) => a !== 'self').map(([a]) => names(a));
    return { kind: 'off', text: `Не подключён: нужна стрелка ${from.join(' или ')} → ${def.name}. Тогда он заберёт часть потока «${absorbs.map((f) => f.label).join('», «')}».` };
  }
  const own = lab.flows.filter((f) => f.chain.some((t) => arr(t).includes(n.type)));
  if (!own.length)
    return {
      kind: 'useless',
      text: `Это не поломка: блок не участвует ни в одном потоке главы, поэтому через него ничего не идёт. ${(def.learn && def.learn.minus[0]) || ''}`.trim().replace(/[^.]$/, '$&.'),
    };
  const tips = own
    .map((f) => {
      const r = flows.find((x) => x.id === f.id) as FlowResult;
      if (!r.ok && r.missing && r.missing[0]) {
        const [a, b] = r.missing as [BlockType, ChainStep],
          onMap = Object.values(nodes).some((o) => arr(b).includes(o.type));
        return `${onMap ? 'нужна стрелка' : `добавь «${names(b)}» и проведи стрелку`} ${name(a)} → ${names(b)}, тогда здесь пойдёт «${f.label}»`;
      }
      if (!r.ok) return `сначала добавь «${names((r.missing as [null, ChainStep])[1])}» для потока «${f.label}»`;
      const via = r.path.map((x) => nodes[x.id]).find((o) => o !== n && f.chain.some((t) => arr(t).includes(o.type) && arr(t).includes(n.type)));
      return via ? `«${f.label}» уже идёт через «${via.def.name}», а не сюда` : null;
    })
    .filter((t): t is string => !!t);
  return { kind: 'off', text: tips.length ? `Не подключён: ${[...new Set(tips)].join('; ')}.` : 'Не подключён: проведи к нему стрелки.' };
}

/**
 * Добавляет блок и сам проводит типовые стрелки из def.links: [откуда, куда], где 'self' это новый блок,
 * а тип может быть списком (берётся первый подходящий). Узел, у которого уже есть такая связь, пропускается.
 */
export function addBlock(lab: Lab, graph: Graph, type: BlockType, pos: [number, number]): AddBlockResult {
  const ids = new Set(graph.nodes.map((n) => n.id));
  let id = type,
    k = 2;
  while (ids.has(id)) id = type + k++;
  const g: Graph = { nodes: graph.nodes.concat({ id, type, x: pos[0], y: pos[1] }), edges: graph.edges.slice() };
  const typeOf = (nid: string) => g.nodes.find((n) => n.id === nid)?.type;
  const pick = (spec: ChainStep, busy: (nid: string) => boolean) =>
    arr(spec)
      .map((t) => g.nodes.filter((n) => n.type === t && n.id !== id))
      .flat()
      .find((n) => !busy(n.id));
  const def = lab.blocks[type];
  (def.links || []).forEach(([a, b]) => {
    if (a === 'self') {
      const t = pick(b, (nid) => g.edges.some((e) => e.to === nid && typeOf(e.from) === type));
      if (t) g.edges.push({ from: id, to: t.id });
    } else {
      const f = pick(a, (nid) => g.edges.some((e) => e.from === nid && typeOf(e.to) === type));
      if (f) g.edges.push({ from: f.id, to: id });
    }
  });
  // bring: без каких блоков этот бесполезен (их добавляем следом); drop: какие стрелки он заменяет.
  let out: Omit<AddBlockResult, 'dropped'> = { graph: g, id, brought: [] };
  (def.bring || [])
    .filter((t) => !out.graph.nodes.some((n) => n.type === t))
    .forEach((t) => {
      const r = addBlock(lab, out.graph, t, lab.blocks[t].pos as [number, number]);
      out = { graph: r.graph, id, brought: out.brought.concat(t) };
    });
  const typeIn = (nid: string) => (out.graph.nodes.find((n) => n.id === nid) as GraphNode).type;
  const dropped = out.graph.edges.filter((e) => (def.drop || []).some(([a, b]) => typeIn(e.from) === a && typeIn(e.to) === b));
  out.graph.edges = out.graph.edges.filter((e) => !dropped.includes(e));
  return Object.assign(out, { dropped });
}

// Какие стрелки осмысленны: соседние шаги в цепочках потоков и типовые связи блоков (def.links).
function linkPairs(lab: Lab): Set<string> {
  if (lab._pairs) return lab._pairs;
  const ok = new Set<string>(),
    add = (a: ChainStep, b: ChainStep) => arr(a).forEach((x) => arr(b).forEach((y) => ok.add(x + '>' + y)));
  lab.flows.forEach((f) => f.chain.slice(1).forEach((t, i) => add(f.chain[i], t)));
  Object.entries(lab.blocks).forEach(([type, def]) => (def.links || []).forEach(([a, b]) => add(a === 'self' ? type : a, b === 'self' ? type : b)));
  return (lab._pairs = ok);
}
export const canLink = (lab: Lab, a: BlockType, b: BlockType) => linkPairs(lab).has(a + '>' + b);
export const linkTargets = (lab: Lab, a: BlockType) => Object.keys(lab.blocks).filter((b) => canLink(lab, a, b));

/**
 * Подбор размера блока с настройками: самый дешёвый, при котором он и те, кого он кормит, загружены не больше TARGET.
 * Если не хватает даже максимума, возвращает максимум с ok: false (null — если у блока нет шагов размеров).
 */
export function sizeFor(lab: Lab, graph: Graph, inputs: Inputs, deep: Deep, stage: string, id: string): SizeResult | null {
  const g0 = graph.nodes.find((n) => n.id === id) as GraphNode,
    def = lab.blocks[g0.type],
    base = tuneOf(def, g0.cfg);
  const ids = [id].concat(graph.edges.filter((e) => e.from === id).map((e) => e.to));
  let best: SizeResult | null = null;
  const sizes = (SIZES[def.tune as TuneKind] as NonNullable<(typeof SIZES)[TuneKind]>)(def);
  for (const s of sizes.sort((a, b) => a.w - b.w)) {
    if ((s.brokers && (s.brokers as number) < (base.rf as number)) || (def.tune === 'kv' && !def.noRepl && (s.replicas as number) < (base.replicas as number))) continue; // не жертвуем надёжностью ради подбора
    const cfg: Cfg = Object.assign({}, base, s);
    delete cfg.w;
    const r = analyze(lab, { nodes: graph.nodes.map((n) => (n.id === id ? Object.assign({}, n, { cfg }) : n)), edges: graph.edges }, inputs, deep, stage);
    best = { cfg, r, ok: ids.every((x) => !r.nodes[x] || r.nodes[x].util <= TARGET + 0.001) };
    if (best.ok) break;
  }
  return best;
}

/** Эталон главы как граф: узел задаётся типом или [тип, id, [x, y]], cfg по id. */
export function refGraph(lab: Lab, stage: string): Graph {
  const R = lab.reference[stage];
  return {
    nodes: R.nodes.map((n) => {
      const [type, id, pos] = (typeof n === 'string' ? [n] : n) as [BlockType, string?, [number, number]?],
        p = (pos || lab.blocks[type].pos) as [number, number],
        cfg = R.cfg && R.cfg[id || type];
      const node: GraphNode = { id: id || type, type, x: p[0], y: p[1] };
      return cfg ? Object.assign(node, { cfg: Object.assign({}, cfg) }) : node;
    }),
    edges: R.edges.map(([from, to]) => ({ from, to })),
  };
}

/**
 * Эталон под текущий сценарий. Если оригинал из книги выдерживает (до 90%), он и возвращается.
 * Иначе по порядку: типовые добавки главы (reference.adapt: кэши, CDN…), пока они снижают перегрузку,
 * потом подбор размеров перегруженных БД и брокеров. Что не вытянуть, уходит в blockers с причиной.
 */
export function adapt(lab: Lab, stage: string, inputs: Inputs, deep: Deep): AdaptResult {
  // Чуть ниже 0,9: эталон ровно на границе цели «до 90%» из-за округления то проходил её, то нет.
  const LIM = 0.9 - 1e-6;
  const run = (g: Graph) => analyze(lab, g, inputs, deep, stage);
  const over = (r: Analysis) => Object.values(r.nodes).reduce((s, n) => s + Math.max(0, n.util - LIM), 0);
  let g = refGraph(lab, stage),
    r = run(g);
  const before = r,
    changes: string[] = [];
  (lab.reference[stage].adapt || []).forEach((step) => {
    if ('replace' in step && step.replace) {
      const a = step as AdaptReplace;
      // Замена технологии (например, Redis → Memcached): те же id и стрелки, другой тип, если это снижает перегрузку.
      // Каждый узел отдельно: второй кэш может обслуживать другой поток, где замена хуже.
      g.nodes
        .filter((n) => n.type === a.replace)
        .forEach(({ id }) => {
          if (r.m.maxU <= LIM) return;
          const g2 = { nodes: g.nodes.map((n) => (n.id === id ? Object.assign({}, n, { type: a.with }) : n)), edges: g.edges },
            r2 = run(g2);
          if (over(r2) < over(r) - 0.01) {
            const by = g.edges
              .filter((e) => e.to === id)
              .map((e) => lab.blocks[(g.nodes.find((n) => n.id === e.from) as GraphNode).type])
              .filter((b) => b.cat === 'svc')
              .map((b) => b.name)
              .join(', ');
            changes.push(`${lab.blocks[a.replace].name}${by ? ` у ${by}` : ''} → ${lab.blocks[a.with].name}: ${a.why}`);
            g = g2;
            r = r2;
          }
        });
      return;
    }
    const a = step as AdaptAdd;
    const id = a.id || a.add,
      from = g.nodes.find((n) => n.type === a.from);
    if (r.m.maxU <= LIM || !from || g.nodes.some((n) => n.id === id)) return;
    const p = (a.pos || lab.blocks[a.add].pos) as [number, number],
      g2 = { nodes: g.nodes.concat({ id, type: a.add, x: p[0], y: p[1] }), edges: g.edges.concat({ from: from.id, to: id }) };
    const r2 = run(g2);
    if (over(r2) < over(r) - 0.01) {
      changes.push(`+ ${lab.blocks[a.add].name}: ${a.why}`);
      g = g2;
      r = r2;
    }
  });
  // Подбор размеров перегруженных БД, кэшей и брокеров.
  const size = (g: Graph, r: Analysis) => {
    const maxed = new Set<string>(),
      ch: string[] = [];
    // Горячий: перегружен сам или его потребители за брокером (фоновый воркер упирается в число партиций).
    const heat = (r: Analysis, n: NodeState) => Math.max(n.util, ...g.edges.filter((e) => e.from === n.id && r.nodes[e.to]).map((e) => r.nodes[e.to].util));
    for (let i = 0; i < 20; i++) {
      const hot = Object.values(r.nodes)
        .filter((n) => n.def.tune && SIZES[n.def.tune] && heat(r, n) > LIM && !maxed.has(n.id))
        .sort((a, b) => heat(r, b) - heat(r, a))[0];
      if (!hot) break;
      const s = sizeFor(lab, g, inputs, deep, stage, hot.id) as SizeResult,
        diff = TUNE[hot.def.tune as TuneKind].filter((f) => s.cfg[f.id] !== hot.cfg[f.id]);
      maxed.add(hot.id);
      if (!diff.length || over(s.r) >= over(r) - 1e-9) continue; // любой выигрыш: перегрузка бывает и в доли процента
      ch.push(`${hot.def.name}: ${diff.map((f) => `${f.label.toLowerCase()} ${hot.cfg[f.id]} → ${s.cfg[f.id]}`).join(', ')}`);
      g = { nodes: g.nodes.map((n) => (n.id === hot.id ? Object.assign({}, n, { cfg: s.cfg }) : n)), edges: g.edges };
      r = s.r;
    }
    return { g, r, ch };
  };
  let sized = size(g, r);
  // Последний шаг: если одна копия системы не вытягивает, делим её на ячейки (cell-based): наименьшее N,
  // при котором после подбора размеров всё держится. Размеры подбираем заново уже для одной ячейки.
  const cellT = lab.reference[stage].cells;
  if (cellT && sized.r.m.maxU > LIM) {
    const add = addBlock(lab, g, cellT, lab.blocks[cellT].pos as [number, number]);
    let best: (ReturnType<typeof size> & { N: number }) | null = null;
    for (const N of (optsOf(TUNE.cell[0]) as number[]).filter((x) => x > 1)) {
      const g2 = { nodes: add.graph.nodes.map((n) => (n.id === add.id ? Object.assign({}, n, { cfg: { cells: N } }) : n)), edges: add.graph.edges };
      best = Object.assign(size(g2, run(g2)), { N });
      if (best.r.m.maxU <= LIM) break;
    }
    if (best && over(best.r) < over(sized.r) - 0.01) {
      best.ch.push(`+ ${lab.blocks[cellT].name}: ${best.N} ячеек, ${lab.blocks[cellT].adaptWhy}`);
      sized = best;
    }
  }
  g = sized.g;
  r = sized.r;
  changes.push(...sized.ch);
  const blockers = Object.values(r.nodes)
    .filter((n) => n.util > LIM && !n.bg)
    .sort((a, b) => b.util - a.util)
    .map((n) => ({ name: n.def.name, util: n.util, limit: n.limit, need: n.need }));
  return { graph: g, r, before, changes, original: !changes.length, ok: r.m.maxU <= LIM, blockers };
}

/** Поля главы, которые проверяет contract (полные типы для интерфейса — в ui/labTypes.ts). */
interface ContractView {
  steps?: { kind: string; stage?: string }[];
  goals?: Record<string, unknown>;
  metrics?: { id: string }[];
  kpiFlows?: { id: string }[];
  mainFlow?: string;
  summary?: { db?: BlockType; core?: unknown; badRow?: { ids: string[] }; [key: string]: unknown };
}

/**
 * Что глава обязана задать сама. Общий код не подставляет умолчаний: раньше ими были значения главы 7,
 * и глава без поля молча показывала «бронь» и «Hotel Service». Возвращает список того, чего не хватает.
 */
export function contract(lab: Lab): string[] {
  const L = lab as Lab & ContractView;
  const miss: string[] = [],
    need = (ok: unknown, what: string) => {
      if (!ok) miss.push(what);
    };
  const S = L.summary || {},
    flow = (id: string) => (lab.flows || []).some((f) => f.id === id),
    block = (t: BlockType | undefined) => !!(lab.blocks || {})[t as BlockType];
  ['id', 'n', 'title', 'intro', 'steps', 'requirements', 'estimate', 'api', 'board', 'scenario', 'blocks', 'flows', 'derive', 'reference', 'problems', 'metrics', 'goals', 'summary', 'overload', 'bgNote'].forEach((k) =>
    need(lab[k] !== undefined, k),
  );
  need(Array.isArray(L.kpiFlows) && L.kpiFlows.length > 0 && L.kpiFlows.every((f) => flow(f.id)), 'kpiFlows: потоки из flows');
  need((L.kpiFlows || []).some((f) => f.id === L.mainFlow), 'mainFlow: один из kpiFlows');
  need(block(S.db), 'summary.db: блок главной БД');
  need(Array.isArray(S.core) && S.core.length > 0, 'summary.core: имена блоков из книги');
  ['script', 'estCard'].forEach((k) => need(typeof S[k] === 'function', 'summary.' + k));
  need(S.badRow && Array.isArray(S.badRow.ids) && S.badRow.ids.every((id) => (L.metrics || []).some((m) => m.id === id)), 'summary.badRow: метрики из metrics');
  ['says', 'tradeoffs', 'pitfalls', 'questions'].forEach((k) => need(S[k], 'summary.' + k));
  (L.steps || [])
    .filter((s) => s.kind === 'map')
    .forEach((s) => {
      need((lab.reference || {})[s.stage as string], 'reference.' + s.stage);
      need((L.goals || {})[s.stage as string], 'goals.' + s.stage);
    });
  Object.entries(lab.blocks || {}).forEach(([t, b]) => {
    need(b.name && b.cat && b.learn && b.learn.what, `blocks.${t}: name, cat, learn.what`);
    need(!b.tune || TUNE[b.tune], `blocks.${t}.tune`);
  });
  (lab.flows || []).forEach((f) => f.chain.forEach((c) => arr(c).forEach((t) => need(block(t), `flows.${f.id}: блок ${t}`))));
  const refType = (n: ReferenceStage['nodes'][number]) => (typeof n === 'string' ? n : n[0]); // [].concat(n)[0]
  Object.values(lab.reference || {}).forEach((ref) => (ref.nodes || []).forEach((n) => need(block(refType(n)), 'reference: блок ' + refType(n))));
  return miss;
}

