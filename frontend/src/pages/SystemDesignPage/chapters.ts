/**
 * Главы System Design симулятора (копия списка CH и BOOKS из public/sd-lab/chapters.js).
 * Сами главы лежат в public/sd-lab/chN/ и открываются в iframe; chapters.test.ts проверяет, что списки не разошлись.
 */
export interface SdBook {
  id: string;
  title: string;
  /** Собственный разбор без книги-первоисточника: числа в главах — допущения. */
  own?: boolean;
}

export interface SdChapter {
  n: number;
  /** Папка главы и ключ прогресса: ch7 → /sd-lab/ch7/index.html, sd-lab-ch7 в localStorage. */
  dir: string;
  book: string;
  abbr: string;
  title: string;
  about: string;
  tech: string[];
}

export const SD_BOOKS: SdBook[] = [
  { id: 'sdi2', title: 'System Design Interview, Vol. 2' },
  { id: 'de', title: 'Data Engineering: конвейеры данных', own: true },
  { id: 'ai', title: 'AI-системы', own: true },
  { id: 'cls', title: 'Классика интервью', own: true },
];

export const SD_CHAPTERS: SdChapter[] = [
  {
    n: 1,
    dir: 'ch1',
    book: 'sdi2',
    abbr: 'PS',
    title: 'Proximity Service',
    about:
      'Поиск мест рядом, как Yelp: 5000 поисков в секунду, geohash или quadtree, кэш по ячейкам.',
    tech: ['Redis', 'MySQL', 'Geohash', 'Quadtree'],
  },
  {
    n: 2,
    dir: 'ch2',
    book: 'sdi2',
    abbr: 'NF',
    title: 'Nearby Friends',
    about:
      'Друзья рядом в реальном времени: 334 тысячи обновлений в секунду, WebSocket и Pub/Sub на каждого пользователя.',
    tech: ['WebSocket', 'Redis', 'Pub/Sub', 'Cassandra'],
  },
  {
    n: 3,
    dir: 'ch3',
    book: 'sdi2',
    abbr: 'GM',
    title: 'Google Maps',
    about:
      'Карты и навигация: миллиард пользователей, тайлы через CDN, граф дорог по тайлам, пробки через Kafka.',
    tech: ['CDN', 'Kafka', 'Cassandra', 'Redis', 'S3', 'Geohash'],
  },
  {
    n: 4,
    dir: 'ch4',
    book: 'sdi2',
    abbr: 'MQ',
    title: 'Distributed Message Queue',
    about: 'Своя Kafka: партиции, лог на диске, pull, группы потребителей, репликация и ISR.',
    tech: ['Kafka', 'ZooKeeper'],
  },
  {
    n: 5,
    dir: 'ch5',
    book: 'sdi2',
    abbr: 'MM',
    title: 'Metrics Monitoring',
    about:
      'Мониторинг метрик и алерты: 10 млн рядов, pull или push, TSDB со сжатием и downsampling.',
    tech: ['Kafka', 'TSDB', 'Prometheus', 'Grafana'],
  },
  {
    n: 6,
    dir: 'ch6',
    book: 'sdi2',
    abbr: 'AD',
    title: 'Ad Click Aggregation',
    about:
      'Клики по рекламе: миллиард в день, потоковая агрегация, event time и watermark, exactly-once.',
    tech: ['Kafka', 'Flink', 'Cassandra', 'Exactly-once'],
  },
  {
    n: 7,
    dir: 'ch7',
    book: 'sdi2',
    abbr: 'HR',
    title: 'Hotel Reservation',
    about:
      'Бронирование отелей: нельзя продать один номер дважды. Инвентарь по типу и дате, идемпотентность, транзакции.',
    tech: ['MySQL', 'Redis', 'Идемпотентность'],
  },
  {
    n: 8,
    dir: 'ch8',
    book: 'sdi2',
    abbr: 'EM',
    title: 'Distributed Email Service',
    about:
      'Почта масштаба Gmail: миллиард ящиков, SMTP на входе и выходе, сотни петабайт писем и вложений в год.',
    tech: ['WebSocket', 'SMTP', 'Cassandra', 'S3', 'Elasticsearch', 'Kafka', 'Redis'],
  },
  {
    n: 9,
    dir: 'ch9',
    book: 'sdi2',
    abbr: 'S3',
    title: 'S3-like Object Storage',
    about:
      'Объектное хранилище в стиле S3: 100 ПБ в год, шесть девяток надёжности, метаданные отдельно от байтов.',
    tech: ['Raft', 'Erasure coding', 'MySQL'],
  },
  {
    n: 10,
    dir: 'ch10',
    book: 'sdi2',
    abbr: 'LB',
    title: 'Gaming Leaderboard',
    about:
      'Рейтинг игроков в реальном времени: 25 млн игроков, sorted set в Redis вместо ORDER BY, шарды по диапазонам очков.',
    tech: ['Redis', 'MySQL', 'Kafka', 'DynamoDB'],
  },
  {
    n: 11,
    dir: 'ch11',
    book: 'sdi2',
    abbr: 'PAY',
    title: 'Payment System',
    about:
      'Платежи маркетплейса через PSP: 10 в секунду, но ровно одно списание, ledger с двойной записью и ежедневная сверка.',
    tech: ['Kafka', 'Идемпотентность', 'Ledger', 'DLQ'],
  },
  {
    n: 12,
    dir: 'ch12',
    book: 'sdi2',
    abbr: 'WL',
    title: 'Digital Wallet',
    about:
      'Кошелёк на миллион переводов в секунду: тысячи шардов, TC/C или Saga, event sourcing на Raft-группах.',
    tech: ['Redis', 'ZooKeeper', 'Saga', '2PC', 'Event sourcing', 'Raft', 'CQRS'],
  },
  {
    n: 13,
    dir: 'ch13',
    book: 'sdi2',
    abbr: 'SE',
    title: 'Stock Exchange',
    about:
      'Биржа: 215 тысяч заявок в секунду в пик, matching engine и sequencer на одном сервере, путь заявки за микросекунды.',
    tech: ['Event sourcing', 'Raft', 'mmap', 'Multicast'],
  },
  {
    n: 14,
    dir: 'ch14',
    book: 'de',
    abbr: 'DL',
    title: 'Batch Data Lake',
    about:
      'Ночной ETL: события, таблицы боевых баз и файлы партнёров собираются в HDFS, Spark строит таблицы Hive и витрины, Airflow держит порядок.',
    tech: ['HDFS', 'Spark', 'Hive', 'Airflow', 'Kafka', 'Parquet', 'Trino'],
  },
  {
    n: 15,
    dir: 'ch15',
    book: 'de',
    abbr: 'RT',
    title: 'Streaming Pipeline',
    about:
      'Аналитика в реальном времени: события через Kafka и потоковую обработку попадают в OLAP за секунды, а копия уходит в озеро.',
    tech: ['Kafka', 'Spark', 'Flink', 'ClickHouse', 'Schema Registry', 'Exactly-once', 'HDFS'],
  },
  {
    n: 16,
    dir: 'ch16',
    book: 'de',
    abbr: 'CDC',
    title: 'CDC и Lakehouse',
    about:
      'Таблицы боевой базы в озере с задержкой в минуты: Debezium читает журнал, Kafka несёт изменения, Iceberg или Hudi принимают обновления и удаления.',
    tech: ['Debezium', 'Kafka', 'Spark', 'Iceberg', 'Hudi', 'Airflow', 'Trino', 'S3'],
  },
  {
    n: 17,
    dir: 'ch17',
    book: 'ai',
    abbr: 'LLM',
    title: 'LLM Inference Service',
    about:
      'Сервис ответов языковой модели: 2 млн токенов в секунду на тысячах GPU, continuous batching, стриминг, лимиты в токенах и кэш префиксов.',
    tech: ['GPU', 'vLLM', 'SSE', 'Redis', 'Kafka', 'Cassandra', 'S3'],
  },
  {
    n: 18,
    dir: 'ch18',
    book: 'ai',
    abbr: 'REC',
    title: 'Recommendation Feed',
    about:
      'Персональная лента: двадцать объектов из ста миллионов за 200 мс. Отбор кандидатов по векторам, каскад ранжирования, feature store и обучение на показах.',
    tech: ['Two-tower', 'ANN', 'Feature store', 'Kafka', 'Flink', 'Redis', 'A/B'],
  },
  {
    n: 19,
    dir: 'ch19',
    book: 'ai',
    abbr: 'RAG',
    title: 'RAG Assistant',
    about:
      'Ответы языковой модели по документам компании: нарезка, гибридный поиск, переранжирование, права в индексе и инкрементальная индексация.',
    tech: ['RAG', 'Elasticsearch', 'ANN', 'Cross-encoder', 'Kafka', 'GPU'],
  },
  {
    n: 20,
    dir: 'ch20',
    book: 'cls',
    abbr: 'KV',
    title: 'Key-Value Store',
    about:
      'Хранилище в духе Dynamo: consistent hashing с виртуальными узлами, кворум N/R/W, векторные часы, hinted handoff, деревья Меркла, gossip.',
    tech: ['Consistent hashing', 'Quorum', 'Vector clocks', 'Merkle tree', 'Gossip', 'LSM'],
  },
  {
    n: 21,
    dir: 'ch21',
    book: 'cls',
    abbr: 'DOC',
    title: 'Collaborative Editor',
    about:
      'Совместная правка как в Google Docs: OT или CRDT, один сервер на документ, WebSocket, журнал операций и снимки, офлайн.',
    tech: ['OT', 'CRDT', 'WebSocket', 'Cassandra', 'S3'],
  },
  {
    n: 22,
    dir: 'ch22',
    book: 'cls',
    abbr: 'MSG',
    title: 'Messenger',
    about:
      'Мессенджер как WhatsApp: долгие соединения, реестр сессий, номер в чате, подтверждения, очереди на устройство, сквозное шифрование.',
    tech: ['WebSocket', 'Redis', 'Cassandra', 'Signal', 'Push'],
  },
  {
    n: 23,
    dir: 'ch23',
    book: 'cls',
    abbr: 'CAB',
    title: 'Ride Matching',
    about:
      'Заказ такси: 250 тысяч координат в секунду, H3-ячейки в Redis, подбор по времени подачи, блокировка водителя, динамическая цена.',
    tech: ['H3', 'Redis', 'Kafka', 'Flink', 'PostgreSQL'],
  },
];

export const findChapter = (dir: string | undefined) => SD_CHAPTERS.find((c) => c.dir === dir);
