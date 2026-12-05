/**
 * Настройки «тяжёлых» блоков, общие для всех глав. book: так делают в книге (остальное эксперименты).
 * Блок включает их через def.tune: 'sql' или 'kafka'; варианты ключа шардирования задаёт глава (def.shardKeys).
 * Тексты здесь общие. Свои слова глава даёт блоку сама: def.hints[поле] для подсказки, def.notes[поле][значение] для пояснения варианта.
 * def.opts: { shards, brokers, partitions } переопределяет шаги размеров для блока главы (почта на миллиард ящиков крупнее отелей).
 */
import type { BlockDef, Cfg, CfgValue, TuneField, TuneKind, TuneOpt } from './types';

/** Автомасштаб держит загрузку около 70%. */
export const TARGET = 0.7;

const optOf = (id: 'shards' | 'brokers' | 'partitions', dflt: number[]) => (def: BlockDef) => (def && def.opts && def.opts[id]) || dflt;

export const TUNE: Record<TuneKind, TuneField[]> = {
  sql: [
    { id: 'replicas', label: 'Реплики для чтения', book: true, opts: [0, 1, 2, 3, 5], value: 0,
      hint: 'Чтения делятся между primary и репликами. Запись всё равно идёт только в primary.' },
    { id: 'sync', label: 'Репликация', when: (c) => (c.replicas as number) > 0, value: 'async',
      opts: [{ v: 'async', label: 'Асинхронная', note: 'Запись не ждёт реплик, но реплика может отставать на доли секунды.' }, { v: 'semi', label: 'Полусинхронная', note: 'Запись ждёт одну реплику, остальные догоняют асинхронно: подтверждённая запись переживает падение primary, а запись медленнее всего на несколько мс.' }, { v: 'sync', label: 'Синхронная', note: 'Запись ждёт подтверждения реплики: данные свежие, но запись медленнее.' }] },
    { id: 'shards', label: 'Шарды', book: true, opts: optOf('shards', [1, 2, 4, 8, 16]), value: 1,
      hint: 'Данные и запись делятся между независимыми БД. Масштабирует запись, но запросы через шарды становятся сложнее.' },
    { id: 'shardKey', label: 'Ключ шардирования', book: true, when: (c, def) => (c.shards as number) > 1 && def.shardKeys, opts: (def) => def.shardKeys, value: (def) => def.shardKeys && def.shardKeys[0].v },
    { id: 'partition', label: 'Партиционирование', value: 'none',
      opts: [{ v: 'none', label: 'Нет' }, { v: 'date', label: 'По дате', note: 'Таблица делится на части внутри одной БД: запросы читают меньше данных (+20% к запасу), старые даты легко архивировать.' }] },
  ],
  kafka: [
    { id: 'brokers', label: 'Брокеры', opts: optOf('brokers', [1, 3, 5, 9]), value: 3,
      hint: 'Серверы кластера. Партиции и их копии раскладываются по брокерам; каждый брокер пишет на диск ограниченный поток.' },
    { id: 'partitions', label: 'Партиции', opts: optOf('partitions', [1, 3, 6, 12, 24]), value: 3,
      hint: 'Единица параллелизма: в группе потребителей на одну партицию работает один потребитель. Больше партиций, больше потребителей.' },
    { id: 'rf', label: 'Репликация (RF)', opts: [1, 2, 3], value: 3,
      hint: 'Сколько брокеров хранят копию партиции. RF=1 дёшево, но падение брокера теряет события. Каждая копия это ещё одна запись на диск брокера.' },
    { id: 'acks', label: 'acks', value: 'all',
      opts: [{ v: '1', label: '1', note: 'Подтверждает только лидер: быстрее, но событие может потеряться при падении лидера.' }, { v: 'all', label: 'all', note: 'Ждём все синхронные реплики: надёжно, чуть медленнее.' }] },
  ],
  rabbit: [
    { id: 'queues', label: 'Очереди', opts: [1, 2, 4, 8], value: 1,
      hint: 'Exchange раскладывает сообщения по очередям. Одна очередь живёт на одном узле и обрабатывается одним ядром, поэтому масштабируют числом очередей.' },
    { id: 'qtype', label: 'Тип очереди', value: 'quorum',
      opts: [{ v: 'classic', label: 'Classic', note: 'Быстрее, но без репликации. Durable-очередь и persistent-сообщения переживут перезапуск узла, но не потерю его диска.' }, { v: 'quorum', label: 'Quorum', note: 'Реплицируется на 3 узла через Raft: надёжно, но пропускная способность примерно вдвое ниже.' }] },
    { id: 'prefetch', label: 'Prefetch', opts: [1, 10, 100], value: 10,
      hint: 'Сколько неподтверждённых сообщений потребитель берёт за раз. 1: честно, но потребитель простаивает в ожидании. 100: быстро, но сообщения копятся у медленного потребителя.' },
  ],
  kv: [
    { id: 'shards', label: 'Шарды (мастера)', opts: optOf('shards', [1, 3, 6, 12, 24, 48]), value: 1,
      hint: 'Redis Cluster делит 16 384 хэш-слота между мастерами: ключ по хэшу попадает в свой шард, и каждый шард держит свою долю чтений. Memcached делит ключи так же, но на клиенте (consistent hashing).' },
    { id: 'replicas', label: 'Реплики на шард', when: (_c, def) => !def.noRepl, opts: [0, 1, 2], value: 1,
      hint: 'Копии шарда для чтения и на случай падения мастера. Масштабируют чтение даже одного ключа, но реплика может отставать на доли секунды.' },
    { id: 'near', label: 'Локальный кэш в сервисе (L1)', value: 'off',
      opts: [{ v: 'off', label: 'Нет' }, { v: 'on', label: 'Да', note: 'Каждая копия сервиса держит горячие ключи у себя в памяти на 1–5 с (Caffeine, near cache). До общего кэша доходит около 40% чтений, а горячий ключ почти целиком читается локально. Цена: копии сервиса могут отставать друг от друга на этот TTL.' }] },
  ],
  cell: [
    { id: 'cells', label: 'Ячеек', opts: [1, 2, 4, 8, 16, 32], value: 4,
      hint: 'Сколько полных копий системы. Роутер по ключу (например, по региону) отправляет пользователя в его ячейку, и каждая ячейка получает 1/N трафика. Ячейки ничего не делят между собой, поэтому сбой одной задевает только 1/N пользователей.' },
  ],
  admit: [
    { id: 'admit', label: 'Пускать в систему', value: 100000,
      opts: [10000, 50000, 100000, 300000, 1000000].map((v) => ({ v, label: v >= 1e6 ? v / 1e6 + ' млн/с' : v / 1000 + ' тыс/с' })),
      hint: 'Сколько запросов в секунду пускать внутрь. Остальные ждут в очереди. Ставь чуть ниже того, что держит самое слабое место.' },
  ],
  gw: [
    { id: 'shed', label: 'Load shedding', value: 'off',
      opts: [{ v: 'off', label: 'Нет', note: 'Перегруженный сервис копит очередь: растёт задержка у всех, и важные запросы тонут вместе с остальными.' },
        { v: 'on', label: 'Да', note: 'Перегруженный сервис сразу отвечает 503 на лишние запросы, начиная с менее важных. Запись получает мощность первой, чтения режутся. Очереди нет, задержка не растёт.' }] },
  ],
  lb: [
    { id: 'layer', label: 'Уровень', value: 'l4',
      opts: [{ v: 'l4', label: 'L4 (TCP)', note: 'Смотрит только IP и порт, TLS не расшифровывает. Очень быстрый и дешёвый, держит миллионы соединений, но не видит URL и не может разводить запросы по путям.' },
        { v: 'l7', label: 'L7 (HTTP)', note: 'Разбирает HTTP: видит путь, заголовки и cookie, сам снимает TLS, может слать /static и /api в разные пулы и повторять запрос. Дороже по CPU: в модели в 2,5 раза меньше запросов на копию и +1 мс.' }] },
    { id: 'alg', label: 'Алгоритм', value: 'rr',
      opts: [{ v: 'rr', label: 'Round robin', note: 'По кругу: 1, 2, 3, 1, 2, 3. Просто, но не учитывает, что запись тяжелее чтения: часть копий за ним перегружена, полезно около 90% их мощности.' },
        { v: 'least', label: 'Least connections', note: 'Шлёт туда, где меньше открытых запросов. Сам выравнивает долгие и короткие запросы: копии за ним загружены ровно.' },
        { v: 'hash', label: 'IP hash', note: 'Один клиент всегда попадает в одну копию (sticky). Нужно, если копия хранит сессию. Но клиенты за одним NAT (офис, мобильный оператор) садятся на одну копию: полезно около 80% мощности.' }] },
  ],
};

export const PREFETCH: Record<number, number> = { 1: 0.6, 10: 1, 100: 1.1 };
export const LBALG: Record<string, number> = { rr: 0.9, least: 1, hash: 0.8 };

export const optsOf = (f: TuneField, def?: BlockDef): TuneOpt[] => (typeof f.opts === 'function' ? f.opts(def as BlockDef) : f.opts) || [];
/** Числовые шаги поля настройки (шарды, брокеры, партиции). */
export const numOpts = (tune: TuneKind, id: string, def: BlockDef) => optsOf(TUNE[tune].find((f) => f.id === id) as TuneField, def) as number[];

export interface Size extends Cfg {
  /** Условная цена варианта: подбор идёт от дешёвых к дорогим. */
  w: number;
}

// Шаги размеров для подбора под нагрузку (от дешёвых к дорогим).
export const SIZES: Partial<Record<TuneKind, (def: BlockDef) => Size[]>> = {
  sql: (def) => numOpts('sql', 'shards', def).flatMap((shards) => [0, 1, 2, 3, 5].map((replicas) => ({ shards, replicas, w: shards * (1 + 0.6 * replicas) }))),
  kafka: (def) => numOpts('kafka', 'brokers', def).flatMap((brokers) => numOpts('kafka', 'partitions', def).map((partitions) => ({ brokers, partitions, w: brokers * 3 + partitions * 0.1 }))),
  rabbit: () => [1, 2, 4, 8].map((queues) => ({ queues, w: queues })),
  kv: (def) => numOpts('kv', 'shards', def).flatMap((shards) => [0, 1, 2].flatMap((replicas) => ['off', 'on'].map((near) => ({ shards, replicas, near, w: shards * (1 + replicas) + (near === 'on' ? 60 : 0) })))),
};

export const sizable = (t: string | undefined) => !!(t && SIZES[t as TuneKind]);

/** Настройки блока: заданные на карте поверх значений по умолчанию. */
export function tuneOf(def: BlockDef, cfg?: Cfg): Cfg {
  const out: Cfg = {};
  (def.tune ? TUNE[def.tune] || [] : []).forEach((f) => {
    const v = cfg && cfg[f.id] !== undefined ? cfg[f.id] : typeof f.value === 'function' ? f.value(def) : f.value;
    out[f.id] = v as CfgValue;
  });
  return out;
}
