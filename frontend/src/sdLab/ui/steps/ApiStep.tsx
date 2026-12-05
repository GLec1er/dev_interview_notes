/**
 * Шаг «API и данные»: общие правила, путь пользователя по ручкам и контракт выбранной ручки, ниже вкладки
 * со схемой данных (ER со стрелками связей), матрицей «ручки × таблицы», таблицами подробно, идеями
 * расширения и вопросами. Порт apiView/bindApi/erLines/jsonHtml/sqlHtml из public/sd-lab/lab/lab.js.
 */
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Box, Stack, Typography } from '@mui/material';
import {
  AttachFileRounded,
  EditOutlined,
  VisibilityOutlined,
  VpnKeyRounded,
} from '@mui/icons-material';
import { fonts, radius, useTokens } from '../../../theme/tokens';
import { useLab } from '../useLab';
import {
  Code,
  FlowDot,
  GroupTitle,
  InlineCode,
  LabCard,
  Muted,
  QuizList,
  StepHead,
  T,
  TabCard,
} from '../kit';
import type { Api, ApiTable, Endpoint } from '../labTypes';
import { CardGrid, JsonView, Method, PathText, Pill, SqlView, Status, Tile } from './common';
import { domId, useJump, useLabColors } from './helpers';

/** Выбранная ручка помнится, пока открыта страница (как apiSel в lab.js). */
const selMemo: Record<string, string> = {};
const remember = (lab: string, id: string) => {
  selMemo[lab] = id;
};

const H5 = ({ children }: { children: ReactNode }) => {
  const { c } = useTokens();
  return (
    <Typography
      component="h5"
      sx={{
        mt: 2,
        mb: 0.75,
        fontSize: '0.72rem',
        fontWeight: 700,
        letterSpacing: '0.05em',
        textTransform: 'uppercase',
        color: c.textSubtle,
        display: 'flex',
        alignItems: 'center',
        gap: 1,
      }}
    >
      {children}
    </Typography>
  );
};

/** Таблица контракта: шапка капителями, прокрутка на телефоне. */
const ApiTableView = ({ head, rows }: { head?: string[]; rows: ReactNode[][] }) => {
  const { c } = useTokens();
  const cell = {
    px: 1,
    py: 0.75,
    borderBottom: `1px solid ${c.border}`,
    textAlign: 'left' as const,
    verticalAlign: 'top' as const,
  };
  return (
    <Box sx={{ overflowX: 'auto', my: 1 }}>
      <Box
        component="table"
        sx={{ borderCollapse: 'collapse', width: '100%', fontSize: '0.82rem', lineHeight: 1.5 }}
      >
        {head && (
          <Box component="thead">
            <Box component="tr">
              {head.map((h) => (
                <Box
                  component="th"
                  key={h}
                  sx={{
                    ...cell,
                    color: c.textSubtle,
                    fontWeight: 600,
                    fontSize: '0.7rem',
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {h}
                </Box>
              ))}
            </Box>
          </Box>
        )}
        <Box component="tbody">
          {rows.map((r, i) => (
            <Box component="tr" key={i}>
              {r.map((v, k) => (
                <Box component="td" key={k} sx={cell}>
                  {v}
                </Box>
              ))}
            </Box>
          ))}
        </Box>
      </Box>
    </Box>
  );
};

const Req = () => {
  const { c } = useTokens();
  return (
    <Box component="b" title="обязательный" sx={{ color: c.danger, ml: 0.25 }}>
      *
    </Box>
  );
};

const Hdrs = ({ list }: { list: string[] }) => (
  <Stack direction="row" flexWrap="wrap" useFlexGap spacing={0.5} sx={{ my: 0.75 }}>
    {list.map((h) => (
      <InlineCode key={h}>{h}</InlineCode>
    ))}
  </Stack>
);

const EpLabel = ({ e }: { e: Endpoint }) => (
  <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
    <Method m={e.method} />
    <PathText path={e.path} />
  </Stack>
);

/** Контракт одной ручки: запрос, ответ, ошибки, SQL, какие таблицы пишет и читает. */
const EndpointPane = ({
  e,
  A,
  toTable,
}: {
  e: Endpoint;
  A: Api;
  toTable: (name: string) => void;
}) => {
  const { L } = useLab();
  const { c } = useTokens();
  const { color, db } = useLabColors();
  const f = L.flows.find((x) => x.id === e.flow);
  const tname = (n: string) => A.tables.find((t) => t.name.split(', ').includes(n))?.name || n;
  return (
    <Box
      id={domId('ep', e.id)}
      data-testid="ep-pane"
      sx={{ borderRadius: `${radius.md}px`, scrollMarginTop: 96 }}
    >
      <Stack
        direction="row"
        flexWrap="wrap"
        useFlexGap
        columnGap={1.25}
        rowGap={0.75}
        alignItems="center"
        sx={{ pb: 1.25, borderBottom: `1px solid ${c.border}` }}
      >
        <EpLabel e={e} />
        <Typography sx={{ fontWeight: 650 }}>{T(e.title)}</Typography>
        {f && (
          <Stack
            direction="row"
            spacing={0.6}
            alignItems="center"
            title="Поток на карте"
            sx={{ fontSize: '0.75rem', color: c.textMuted }}
          >
            <FlowDot color={color(f.color)} size={8} />
            <span>{T(f.label)}</span>
          </Stack>
        )}
        <Typography sx={{ ml: { sm: 'auto' }, fontSize: '0.75rem', color: c.textSubtle }}>
          {T(e.who)}
        </Typography>
      </Stack>
      <Typography sx={{ mt: 1.25, lineHeight: 1.6, fontSize: '0.92rem' }}>{T(e.about)}</Typography>
      {e.extra && (
        <Stack
          direction="row"
          spacing={0.75}
          sx={{ mt: 0.75, color: c.textMuted, fontSize: '0.82rem', lineHeight: 1.5 }}
        >
          <AttachFileRounded sx={{ fontSize: 16, mt: '2px', color: c.textSubtle }} aria-hidden />
          <span>{T(e.extra)}</span>
        </Stack>
      )}

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 360px), 1fr))',
          columnGap: 2.5,
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <H5>Запрос</H5>
          {e.example && <Code>{e.example}</Code>}
          {e.headers && <Hdrs list={e.headers} />}
          {e.params && (
            <ApiTableView
              head={['Параметр', 'Где', 'Тип', 'Описание']}
              rows={e.params.map(([n, w, t, r, d]) => [
                <>
                  <InlineCode>{n}</InlineCode>
                  {r && <Req />}
                </>,
                <Muted small>{w}</Muted>,
                <Muted small>{t}</Muted>,
                T(d),
              ])}
            />
          )}
          {e.body != null && <JsonView value={e.body} />}
          {e.bodyFields && (
            <ApiTableView
              head={['Поле', 'Тип', 'Зачем']}
              rows={e.bodyFields.map(([n, t, r, d]) => [
                <>
                  <InlineCode>{n}</InlineCode>
                  {r && <Req />}
                </>,
                <Muted small>{t}</Muted>,
                T(d),
              ])}
            />
          )}
          {!e.params && e.body == null && <Muted small>Без параметров.</Muted>}
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <H5>
            Ответ <Status code={parseInt(e.ok.status, 10) || 200}>{e.ok.status}</Status>
          </H5>
          {e.ok.headers && <Hdrs list={e.ok.headers} />}
          <JsonView value={e.ok.body} />
          {e.fields && (
            <ApiTableView rows={e.fields.map(([n, d]) => [<InlineCode>{n}</InlineCode>, T(d)])} />
          )}
        </Box>
      </Box>

      <H5>Ошибки</H5>
      <ApiTableView
        head={['HTTP', 'code', 'Когда']}
        rows={e.errors.map(([h, code, d]) => [
          <Status code={Number(h)}>{h}</Status>,
          <InlineCode>{code}</InlineCode>,
          T(d),
        ])}
      />
      {e.sql && (
        <>
          <H5>Что происходит в БД</H5>
          <SqlView sql={e.sql} />
        </>
      )}
      <Stack direction="row" flexWrap="wrap" useFlexGap spacing={0.75} sx={{ mt: 1.5 }}>
        {e.writes.map((t) => (
          <Pill key={'w' + t} color={db} onClick={() => toTable(tname(t))}>
            <EditOutlined aria-hidden /> пишет {t}
          </Pill>
        ))}
        {e.reads.map((t) => (
          <Pill key={'r' + t} onClick={() => toTable(tname(t))}>
            <VisibilityOutlined aria-hidden /> читает {t}
          </Pill>
        ))}
      </Stack>
    </Box>
  );
};

/** Схема данных: базы колонками, таблицы с колонками, стрелки связей поверх (SVG). */
const ErDiagram = ({ A, toTable }: { A: Api; toTable: (name: string) => void }) => {
  const { c } = useTokens();
  const { db } = useLabColors();
  const box = useRef<HTMLDivElement>(null);
  const [lines, setLines] = useState<{
    w: number;
    h: number;
    paths: { d: string; soft: boolean; key: string }[];
  }>({ w: 0, h: 0, paths: [] });

  // Стрелки связей: от колонки со ссылкой к колонке, на которую она ссылается.
  const draw = useCallback(() => {
    const er = box.current;
    if (!er) return;
    const b = er.getBoundingClientRect();
    const R = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { l: r.left - b.left, r: r.right - b.left, y: r.top - b.top + r.height / 2 };
    };
    const col = (t: string, n: string) =>
      er.querySelector(`[data-col="${CSS.escape(t + '.' + n)}"]`);
    const paths = A.tables.flatMap((t) =>
      t.cols
        .filter((x) => x.ref)
        .map((x) => {
          const a = col(t.name, x.n),
            z = col(x.ref!.t, x.ref!.c);
          if (!a || !z) return null;
          const P = R(a),
            Q = R(z),
            same = Math.abs(P.l - Q.l) < 40;
          // одна колонка БД: петля слева; иначе от ближнего края к ближнему краю
          const [x1, x2, c1, c2] = same
            ? [P.l, Q.l, P.l - 28, Q.l - 28]
            : P.l > Q.l
              ? [P.l, Q.r, P.l - 40, Q.r + 40]
              : [P.r, Q.l, P.r + 40, Q.l - 40];
          return {
            d: `M${x1},${P.y} C${c1},${P.y} ${c2},${Q.y} ${x2},${Q.y}`,
            soft: !!x.ref!.soft,
            key: `${t.name}.${x.n}`,
          };
        })
        .filter((p): p is { d: string; soft: boolean; key: string } => !!p),
    );
    setLines({ w: er.scrollWidth, h: er.scrollHeight, paths });
  }, [A]);

  useLayoutEffect(() => {
    draw();
    if (typeof ResizeObserver === 'undefined' || !box.current) return;
    const ro = new ResizeObserver(() => draw());
    ro.observe(box.current);
    return () => ro.disconnect();
  }, [draw]);

  const n = Math.min(4, Math.max(1, A.dbs.length));
  return (
    <Box
      ref={box}
      sx={{
        position: 'relative',
        display: 'grid',
        gridTemplateColumns: {
          xs: 'minmax(0,1fr)',
          sm: `repeat(${Math.min(2, n)}, minmax(0,1fr))`,
          lg: `repeat(${n}, minmax(0,1fr))`,
        },
        gap: { xs: 2, sm: '40px 56px' },
        p: { xs: 0.5, sm: '4px 4px 4px 30px' },
        overflowX: 'auto',
        mt: 1.5,
      }}
    >
      <Box
        component="svg"
        aria-hidden
        width={lines.w || undefined}
        height={lines.h || undefined}
        sx={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          overflow: 'visible',
          color: db,
          display: { xs: 'none', sm: 'block' },
        }}
      >
        <defs>
          <marker
            id="erArr"
            viewBox="0 0 8 8"
            refX="7"
            refY="4"
            markerWidth="7"
            markerHeight="7"
            orient="auto"
          >
            <path d="M0,0 L8,4 L0,8 z" fill="currentColor" />
          </marker>
          <marker
            id="erArrSoft"
            viewBox="0 0 8 8"
            refX="7"
            refY="4"
            markerWidth="7"
            markerHeight="7"
            orient="auto"
          >
            <path d="M0,0 L8,4 L0,8 z" fill={c.textSubtle} />
          </marker>
        </defs>
        {lines.paths.map((p) => (
          <path
            key={p.key}
            d={p.d}
            fill="none"
            stroke={p.soft ? c.textSubtle : 'currentColor'}
            strokeWidth={1.5}
            strokeDasharray={p.soft ? '5 4' : undefined}
            opacity={0.85}
            markerEnd={`url(#${p.soft ? 'erArrSoft' : 'erArr'})`}
          />
        ))}
      </Box>
      {A.dbs.map((d) => (
        <Stack key={d.id} spacing={1.5} sx={{ minWidth: 0 }}>
          <Box sx={{ borderBottom: `2px solid ${db}`, pb: 0.5 }}>
            <Typography sx={{ fontWeight: 650, fontSize: '0.9rem' }}>{T(d.name)}</Typography>
            <Typography sx={{ fontSize: '0.75rem', color: c.textSubtle }}>{T(d.owner)}</Typography>
          </Box>
          {A.tables
            .filter((t) => t.db === d.id)
            .map((t) => (
              <Box
                key={t.name}
                component="button"
                type="button"
                id={domId('er', t.name)}
                onClick={() => toTable(t.name)}
                sx={{
                  position: 'relative',
                  zIndex: 1,
                  font: 'inherit',
                  textAlign: 'left',
                  color: 'inherit',
                  bgcolor: c.surface2,
                  border: `1px solid ${c.border}`,
                  borderTop: `3px solid ${db}`,
                  borderRadius: `${radius.md}px`,
                  p: 0,
                  pt: 0.75,
                  pb: 0.5,
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  transition: 'border-color .15s',
                  '&:hover': { borderColor: c.accent, borderTopColor: db },
                  '&:focus-visible': { outline: `2px solid ${c.accent}`, outlineOffset: 2 },
                }}
              >
                <Box
                  component="b"
                  sx={{
                    px: 1.1,
                    pb: 0.5,
                    mb: 0.25,
                    fontFamily: fonts.mono,
                    fontSize: '0.8rem',
                    borderBottom: `1px solid ${c.border}`,
                  }}
                >
                  {t.name}
                </Box>
                {t.cols.map((x) => (
                  <Box
                    key={x.n}
                    component="span"
                    data-col={`${t.name}.${x.n}`}
                    sx={{
                      display: 'flex',
                      gap: 0.5,
                      alignItems: 'baseline',
                      px: 1.1,
                      py: '1px',
                      fontFamily: fonts.mono,
                      fontSize: '0.74rem',
                      whiteSpace: 'nowrap',
                      fontWeight: x.k ? 700 : 400,
                    }}
                  >
                    <Box
                      component="i"
                      sx={{
                        width: 14,
                        flex: '0 0 auto',
                        alignSelf: 'center',
                        display: 'inline-flex',
                      }}
                    >
                      {/PK/.test(x.k || '') && (
                        <VpnKeyRounded
                          sx={{ fontSize: 11, color: db }}
                          titleAccess="первичный ключ"
                        />
                      )}
                    </Box>
                    {x.n}
                    <Box
                      component="em"
                      sx={{
                        fontStyle: 'normal',
                        color: c.textSubtle,
                        fontSize: '0.66rem',
                        ml: 'auto',
                        fontWeight: 400,
                      }}
                    >
                      {x.t}
                    </Box>
                    {x.ref && (
                      <Box
                        component="u"
                        sx={{
                          display: { xs: 'inline', sm: 'none' },
                          textDecoration: 'none',
                          color: x.ref.soft ? c.textSubtle : db,
                          fontSize: '0.66rem',
                        }}
                      >
                        → {x.ref.t}
                      </Box>
                    )}
                  </Box>
                ))}
              </Box>
            ))}
        </Stack>
      ))}
    </Box>
  );
};

/** Ключи колонки бейджами: PK цвета БД, FK акцентом, CK бирюзой. */
const KeyBadges = ({ k }: { k?: string }) => {
  const { c } = useTokens();
  const { db, p } = useLabColors();
  const look: Record<string, [string, string]> = { fk: [c.accent, c.onAccent], ck: [p.f6, '#fff'] };
  return (
    <>
      {(k || '')
        .split(' ')
        .filter(Boolean)
        .map((x) => {
          const [bg, fg] = look[x.toLowerCase()] || [db, '#fff'];
          return (
            <Box
              key={x}
              component="span"
              sx={{
                display: 'inline-block',
                fontFamily: fonts.mono,
                fontWeight: 700,
                fontSize: '0.66rem',
                lineHeight: 1.5,
                px: 0.6,
                borderRadius: `${radius.xs}px`,
                mr: 0.5,
                bgcolor: bg,
                color: fg,
              }}
            >
              {x}
            </Box>
          );
        })}
    </>
  );
};

const LinkBtn = ({
  children,
  onClick,
  title,
  soft,
  color,
}: {
  children: ReactNode;
  onClick: () => void;
  title?: string;
  soft?: boolean;
  color?: string;
}) => {
  const { c } = useTokens();
  return (
    <Box
      component="button"
      type="button"
      title={title}
      onClick={onClick}
      sx={{
        font: 'inherit',
        bgcolor: 'transparent',
        border: 0,
        p: 0,
        cursor: 'pointer',
        textAlign: 'left',
        color: soft ? c.textSubtle : color || 'inherit',
        textDecoration: soft ? 'underline dashed' : 'none',
        textUnderlineOffset: 3,
        '&:hover': { color: c.accent },
        '&:focus-visible': { outline: `2px solid ${c.accent}`, borderRadius: 1 },
      }}
    >
      {children}
    </Box>
  );
};

/** Карточка таблицы во вкладке «Таблицы подробно». */
const TableCard = ({
  t,
  A,
  toTable,
  toEp,
}: {
  t: ApiTable;
  A: Api;
  toTable: (name: string) => void;
  toEp: (id: string) => void;
}) => {
  const { c } = useTokens();
  const { db } = useLabColors();
  const dbName = A.dbs.find((d) => d.id === t.db)?.name || '';
  const back = A.tables.flatMap((o) =>
    o.cols.filter((x) => x.ref && x.ref.t === t.name).map((x) => [o, x] as const),
  );
  const usage = A.endpoints
    .flatMap((e) => [
      ...(e.writes.includes(t.name) ? [[e, 'w'] as const] : []),
      ...(e.reads.includes(t.name) ? [[e, 'r'] as const] : []),
    ])
    .filter(([e, m]) => !(m === 'r' && e.writes.includes(t.name)));
  return (
    <Tile id={domId('tbl', t.name)} sx={{ borderTop: `3px solid ${db}` }}>
      <Stack
        direction="row"
        flexWrap="wrap"
        useFlexGap
        columnGap={1}
        rowGap={0.5}
        alignItems="baseline"
        justifyContent="space-between"
      >
        <Box component="code" sx={{ fontFamily: fonts.mono, fontWeight: 700, fontSize: '0.9rem' }}>
          {t.name}
        </Box>
        {dbName && (
          <Box
            component="span"
            sx={{
              fontSize: '0.72rem',
              px: 1,
              py: 0.1,
              borderRadius: `${radius.pill}px`,
              border: `1px solid ${db}`,
              color: db,
            }}
          >
            {T(dbName)}
          </Box>
        )}
        {t.rows && (
          <Muted small sx={{ flexBasis: '100%' }}>
            {T(t.rows)}
          </Muted>
        )}
      </Stack>
      <Typography sx={{ fontSize: '0.88rem', lineHeight: 1.55, my: 1 }}>{T(t.why)}</Typography>
      <ApiTableView
        head={['Колонка', 'Тип', 'Ключ и ограничения', 'Смысл']}
        rows={t.cols.map((x) => [
          <InlineCode>{x.n}</InlineCode>,
          <Muted small>{x.t}</Muted>,
          <>
            <KeyBadges k={x.k} />
            {x.c && (
              <Box
                component="span"
                sx={{
                  fontFamily: fonts.mono,
                  fontWeight: 600,
                  fontSize: '0.68rem',
                  color: db,
                  whiteSpace: 'nowrap',
                }}
              >
                {x.c}
              </Box>
            )}
            {x.ref && (
              <Box sx={{ fontSize: '0.72rem', mt: 0.25 }}>
                <LinkBtn
                  soft={x.ref.soft}
                  color={db}
                  title={
                    x.ref.soft ? 'Другая БД: связь держит код, а не FOREIGN KEY' : 'FOREIGN KEY'
                  }
                  onClick={() => toTable(x.ref!.t)}
                >
                  → {x.ref.t}.{x.ref.c}
                </LinkBtn>
              </Box>
            )}
          </>,
          T(x.d),
        ])}
      />
      {t.extra && (
        <Box
          component="ul"
          sx={{ m: 0, mt: 1, pl: 2.5, fontSize: '0.82rem', lineHeight: 1.55, color: c.textMuted }}
        >
          {t.extra.map((x) => (
            <li key={x}>{T(x)}</li>
          ))}
        </Box>
      )}
      {back.length > 0 && (
        <Muted small sx={{ mt: 1 }}>
          На неё ссылаются:{' '}
          {back.map(([o, x], i) => (
            <span key={o.name + x.n}>
              {i > 0 && ', '}
              <LinkBtn soft={x.ref!.soft} onClick={() => toTable(o.name)}>
                {o.name}.{x.n}
              </LinkBtn>
            </span>
          ))}
        </Muted>
      )}
      <Stack direction="row" flexWrap="wrap" useFlexGap spacing={0.75} sx={{ mt: 1.25 }}>
        {usage.length ? (
          usage.map(([e, m]) => (
            <Pill key={e.id + m} color={m === 'w' ? db : undefined} onClick={() => toEp(e.id)}>
              {m === 'w' ? (
                <EditOutlined aria-label="пишет" />
              ) : (
                <VisibilityOutlined aria-label="читает" />
              )}{' '}
              {e.method} {e.path}
            </Pill>
          ))
        ) : (
          <Muted small>Ни одна ручка главы не трогает её напрямую.</Muted>
        )}
      </Stack>
    </Tile>
  );
};

export const ApiStep = () => {
  const { L } = useLab();
  const { c } = useTokens();
  const { db } = useLabColors();
  const jump = useJump();
  const A = L.api;
  const byId = Object.fromEntries(A.endpoints.map((e) => [e.id, e]));
  const [sel, setSelRaw] = useState(() =>
    byId[selMemo[L.id]] ? selMemo[L.id] : (A.endpoints.find((e) => e.key) || A.endpoints[0]).id,
  );
  const [tab, setTab] = useState<string>();
  const setSel = (id: string) => {
    remember(L.id, id);
    setSelRaw(id);
  };
  const ep = byId[sel] || A.endpoints[0];

  const toTable = (name: string) =>
    jump(domId('tbl', name), { open: () => setTab('tbls'), block: 'start' });
  /** Ручка выбрана не из списка слева: контракт меняется, и к нему прокручиваем со вспышкой. */
  const toEp = (id: string) => {
    setSel(id);
    jump(domId('ep', id), { block: 'start' });
  };

  // Слева путь пользователя по ручкам, справа контракт выбранной. Ручки вне пути идут в конце списка.
  const inJour = new Set(A.journey.map((j) => j.ep));
  const list = [
    ...A.journey,
    ...A.endpoints.filter((e) => !inJour.has(e.id)).map((e) => ({ ep: e.id, text: e.title })),
  ];

  const mxCell = {
    px: 1,
    py: 0.75,
    borderBottom: `1px solid ${c.border}`,
    textAlign: 'center' as const,
    fontSize: '0.78rem',
    whiteSpace: 'nowrap' as const,
  };
  const legend = (
    <Stack
      direction="row"
      spacing={1.5}
      alignItems="center"
      sx={{
        fontSize: '0.8rem',
        color: c.textMuted,
        '& svg': { fontSize: 15, verticalAlign: '-3px' },
      }}
    >
      <span>
        <VisibilityOutlined aria-hidden /> читает
      </span>
      <span>
        <EditOutlined aria-hidden /> пишет
      </span>
    </Stack>
  );

  return (
    <Box>
      <StepHead intro={A.intro} />

      <LabCard sx={{ mb: 2 }}>
        <GroupTitle first>Общие правила</GroupTitle>
        <Box
          component="dl"
          sx={{
            m: 0,
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 300px), 1fr))',
            gap: 1.25,
          }}
        >
          {A.conventions.map((x) => (
            <Box
              key={x.k}
              sx={{
                border: `1px solid ${c.border}`,
                borderRadius: `${radius.md}px`,
                px: 1.5,
                py: 1.1,
              }}
            >
              <Box
                component="dt"
                sx={{ fontSize: '0.75rem', color: c.textSubtle, fontWeight: 600 }}
              >
                {T(x.k)}
              </Box>
              <Box component="dd" sx={{ m: 0, mt: 0.4, fontSize: '0.86rem', lineHeight: 1.5 }}>
                {T(x.v)}
              </Box>
            </Box>
          ))}
        </Box>
      </LabCard>

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: 'minmax(0,1fr)', lg: 'minmax(0,380px) minmax(0,1fr)' },
          gap: 2,
          alignItems: 'start',
          mb: 2,
        }}
      >
        <LabCard sx={{ position: { lg: 'sticky' }, top: { lg: 80 } }}>
          <GroupTitle first>{T(A.journeyTitle || 'Путь пользователя по ручкам')}</GroupTitle>
          <Muted small sx={{ mb: 1.25 }}>
            Нажми на ручку, чтобы увидеть контракт. Цветная метка показывает поток на карте.
          </Muted>
          <Box
            component="ol"
            sx={{
              listStyle: 'none',
              m: 0,
              p: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: 0.75,
            }}
          >
            {list.map((j, i) => {
              const e = j.ep ? byId[j.ep] : undefined;
              const on = !!e && e.id === ep.id;
              return (
                <Box
                  component="li"
                  key={i}
                  sx={{ display: 'flex', gap: 1.25, alignItems: 'flex-start' }}
                >
                  <Box
                    aria-hidden
                    sx={{
                      flex: '0 0 auto',
                      mt: 0.75,
                      width: 22,
                      height: 22,
                      borderRadius: '50%',
                      bgcolor: c.surface2,
                      border: `1px solid ${c.border}`,
                      display: 'grid',
                      placeItems: 'center',
                      fontSize: '0.72rem',
                      color: c.textMuted,
                    }}
                  >
                    {i + 1}
                  </Box>
                  {e ? (
                    <Box
                      component="button"
                      type="button"
                      aria-pressed={on}
                      onClick={() => setSel(e.id)}
                      sx={{
                        all: 'unset',
                        boxSizing: 'border-box',
                        cursor: 'pointer',
                        flex: 1,
                        minWidth: 0,
                        display: 'grid',
                        gap: 0.5,
                        border: `1px solid ${on ? c.accent : c.border}`,
                        borderRadius: `${radius.md}px`,
                        px: 1.25,
                        py: 0.9,
                        bgcolor: on ? c.accentSoft : 'transparent',
                        boxShadow: on ? `inset 3px 0 0 ${c.accent}` : 'none',
                        transition: 'border-color .15s, background-color .15s',
                        '&:hover': { borderColor: c.accent },
                        '&:focus-visible': { outline: `2px solid ${c.accent}`, outlineOffset: 2 },
                      }}
                    >
                      <EpLabel e={e} />
                      <Box
                        component="span"
                        sx={{ fontSize: '0.8rem', color: c.textMuted, lineHeight: 1.45 }}
                      >
                        {T(j.text)}
                      </Box>
                    </Box>
                  ) : (
                    <Box
                      sx={{ flex: 1, minWidth: 0, display: 'grid', gap: 0.5, px: 1.25, py: 0.9 }}
                    >
                      <Box>
                        <Method m="INT" label="внутри" />
                      </Box>
                      <Box
                        component="span"
                        sx={{ fontSize: '0.8rem', color: c.textMuted, lineHeight: 1.45 }}
                      >
                        {T(j.text)}
                      </Box>
                    </Box>
                  )}
                </Box>
              );
            })}
          </Box>
        </LabCard>
        <LabCard>
          <EndpointPane key={ep.id} e={ep} A={A} toTable={toTable} />
        </LabCard>
      </Box>

      <TabCard
        store="api"
        value={tab}
        onChange={setTab}
        tabs={[
          {
            id: 'er',
            label: 'Схема данных',
            content: (
              <>
                <Muted small>
                  Таблицы сгруппированы по базам: у каждого сервиса своя БД, как на карте.{' '}
                  <VpnKeyRounded
                    sx={{ fontSize: 13, color: db, verticalAlign: '-2px' }}
                    aria-hidden
                  />{' '}
                  первичный ключ. Сплошная стрелка это FOREIGN KEY внутри одной БД. Пунктир это
                  связь между разными БД: БД её не проверяет, за неё отвечает код сервиса. Нажми на
                  таблицу, чтобы открыть подробности.
                </Muted>
                <ErDiagram A={A} toTable={toTable} />
              </>
            ),
          },
          {
            id: 'mx',
            label: 'Ручки и таблицы',
            content: (
              <>
                <Stack direction="row" flexWrap="wrap" useFlexGap spacing={1.5} alignItems="center">
                  {legend}
                  <Muted small>Нажми на ручку или таблицу, чтобы перейти к ней.</Muted>
                </Stack>
                <Box sx={{ overflowX: 'auto', mt: 1.5 }}>
                  <Box component="table" sx={{ borderCollapse: 'collapse', width: '100%' }}>
                    <Box component="thead">
                      <Box component="tr">
                        <Box
                          component="th"
                          sx={{
                            ...mxCell,
                            textAlign: 'left',
                            color: c.textSubtle,
                            fontWeight: 600,
                          }}
                        >
                          Ручка
                        </Box>
                        {A.tables.map((t) => (
                          <Box component="th" key={t.name} sx={{ ...mxCell, fontWeight: 600 }}>
                            <LinkBtn onClick={() => toTable(t.name)}>
                              <Box
                                component="span"
                                sx={{ fontFamily: fonts.mono, fontSize: '0.74rem' }}
                              >
                                {t.name}
                              </Box>
                            </LinkBtn>
                          </Box>
                        ))}
                      </Box>
                    </Box>
                    <Box component="tbody">
                      {A.endpoints.map((e) => (
                        <Box
                          component="tr"
                          key={e.id}
                          sx={{
                            '&:hover td': { boxShadow: `inset 0 0 0 999px ${c.surfaceHover}` },
                          }}
                        >
                          <Box component="td" sx={{ ...mxCell, textAlign: 'left' }}>
                            <LinkBtn onClick={() => toEp(e.id)}>
                              <EpLabel e={e} />
                            </LinkBtn>
                          </Box>
                          {A.tables.map((t) => {
                            const w = e.writes.includes(t.name),
                              r = e.reads.includes(t.name);
                            return (
                              <Box
                                component="td"
                                key={t.name}
                                sx={{
                                  ...mxCell,
                                  bgcolor: w ? c.warningSoft : r ? c.accentSoft : undefined,
                                  '& svg': { fontSize: 15, verticalAlign: 'middle' },
                                }}
                              >
                                {w ? (
                                  <EditOutlined aria-label="пишет" sx={{ color: c.warning }} />
                                ) : r ? (
                                  <VisibilityOutlined
                                    aria-label="читает"
                                    sx={{ color: c.accent }}
                                  />
                                ) : null}
                              </Box>
                            );
                          })}
                        </Box>
                      ))}
                    </Box>
                  </Box>
                </Box>
              </>
            ),
          },
          {
            id: 'tbls',
            label: 'Таблицы подробно',
            n: A.tables.length,
            content: (
              <CardGrid min={420} gap={1.5}>
                {A.tables.map((t) => (
                  <TableCard key={t.name} t={t} A={A} toTable={toTable} toEp={toEp} />
                ))}
              </CardGrid>
            ),
          },
          A.more && {
            id: 'more',
            label: 'Что можно добавить',
            content: (
              <>
                <Typography sx={{ lineHeight: 1.6, mb: 1.5 }}>{T(A.more.intro)}</Typography>
                <Box
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))',
                    gap: 2,
                  }}
                >
                  <Box>
                    <GroupTitle first>Таблицы</GroupTitle>
                    <Stack spacing={1}>
                      {A.more.tables.map((t) => (
                        <Tile key={t.name} dashed sx={{ py: 1.1 }}>
                          <InlineCode>{t.name}</InlineCode>
                          <Typography sx={{ fontSize: '0.85rem', lineHeight: 1.5, my: 0.5 }}>
                            {T(t.when)}
                          </Typography>
                          <Muted small sx={{ fontFamily: fonts.mono, fontSize: '0.72rem' }}>
                            {t.cols}
                          </Muted>
                        </Tile>
                      ))}
                    </Stack>
                  </Box>
                  <Box>
                    <GroupTitle first>Ручки</GroupTitle>
                    <Stack spacing={1}>
                      {A.more.endpoints.map((t) => (
                        <Tile key={t.ep} dashed sx={{ py: 1.1 }}>
                          <InlineCode>{t.ep}</InlineCode>
                          <Typography sx={{ fontSize: '0.85rem', lineHeight: 1.5, mt: 0.5 }}>
                            {T(t.when)}
                          </Typography>
                        </Tile>
                      ))}
                    </Stack>
                  </Box>
                </Box>
              </>
            ),
          },
          {
            id: 'quiz',
            label: 'Проверь себя',
            n: A.quiz.length,
            content: <QuizList items={A.quiz} />,
          },
        ]}
      />
    </Box>
  );
};
