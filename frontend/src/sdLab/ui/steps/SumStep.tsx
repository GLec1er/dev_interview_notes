/**
 * Шаг «Итог» (перенос `sumView`/`bindSum` из `public/sd-lab/lab/lab.js`): результат по шагам, схема против эталона,
 * решения против книги, рассказ на интервью с цифрами ученика, компромиссы, ошибки и вопросы для повторения.
 * Во время пробного интервью итог закрыт (`IvLocked`).
 */
import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Box, Button, Stack, Typography } from '@mui/material';
import { CheckRounded, ContentCopyRounded, RestartAltRounded } from '@mui/icons-material';
import { bitSay, pickLine } from '../../../components/ui/bitVoice';
import { fonts, radius, useTokens } from '../../../theme/tokens';
import { dec1, fmt, money, ms } from '../format';
import { IvLocked, IvResultCard } from '../interview';
import { DataTable, GroupTitle, LabCard, Muted, Note, QuizList, StepHead, T } from '../kit';
import { useLab } from '../useLab';
import { buildSummary, mainFlowOf, mainLatency, summaryMarkdown } from './sumData';

type Tone = 'ok' | 'no' | null;

const ResultTile = ({
  title,
  value,
  sub,
  ok,
  onClick,
}: {
  title: string;
  value: ReactNode;
  sub: string;
  ok: Tone;
  onClick?: () => void;
}) => {
  const { c } = useTokens();
  const top = ok === 'ok' ? c.success : ok === 'no' ? c.warning : c.border;
  return (
    <Box
      component={onClick ? 'button' : 'div'}
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      sx={{
        all: 'unset',
        boxSizing: 'border-box',
        cursor: onClick ? 'pointer' : 'default',
        display: 'flex',
        flexDirection: 'column',
        gap: 0.25,
        minWidth: 0,
        p: 1.5,
        border: `1px solid ${c.border}`,
        borderTop: `3px solid ${top}`,
        borderRadius: `${radius.md}px`,
        bgcolor: c.surface2,
        transition: 'border-color .15s, transform .15s',
        '&:hover': onClick
          ? { borderColor: c.accent, borderTopColor: top, transform: 'translateY(-1px)' }
          : undefined,
        '&:focus-visible': { outline: `2px solid ${c.accent}`, outlineOffset: 2 },
      }}
    >
      <Typography component="small" sx={{ fontSize: '0.75rem', color: c.textMuted }}>
        {title}
      </Typography>
      <Typography
        component="b"
        sx={{
          fontSize: '1.3rem',
          fontWeight: 700,
          fontVariantNumeric: 'tabular-nums',
          lineHeight: 1.3,
          overflowWrap: 'anywhere',
        }}
      >
        {value}
      </Typography>
      <Typography
        component="span"
        sx={{ fontSize: '0.75rem', color: c.textMuted, overflowWrap: 'anywhere' }}
      >
        {sub}
      </Typography>
    </Box>
  );
};

/** Ячейка «твоя» в сравнении: зелёная — не хуже эталона, красная — хуже. */
const Cmp = ({ v, better }: { v: ReactNode; better: boolean | null }) => {
  const { c } = useTokens();
  if (better === null)
    return (
      <Box component="span" sx={{ fontVariantNumeric: 'tabular-nums' }}>
        {v}
      </Box>
    );
  return (
    <Box
      component="span"
      data-better={better}
      title={better ? 'не хуже эталона' : 'хуже эталона'}
      sx={{
        display: 'inline-block',
        px: 0.75,
        borderRadius: `${radius.xs}px`,
        fontWeight: 650,
        fontVariantNumeric: 'tabular-nums',
        color: better ? c.success : c.danger,
        bgcolor: better ? c.successSoft : c.dangerSoft,
      }}
    >
      {v}
    </Box>
  );
};

const Chips = ({
  label,
  items,
  tone,
}: {
  label: string;
  items: string[];
  tone: 'mine' | 'ref';
}) => {
  const { c } = useTokens();
  return (
    <Box sx={{ mt: 1.25 }}>
      <Typography sx={{ fontSize: '0.8rem', color: c.textMuted, mb: 0.5 }}>{label}</Typography>
      <Stack direction="row" flexWrap="wrap" useFlexGap spacing={0.5}>
        {items.map((n) => (
          <Box
            key={n}
            component="span"
            sx={{
              px: 1,
              py: 0.25,
              fontSize: '0.78rem',
              borderRadius: `${radius.pill}px`,
              border: `1px ${tone === 'mine' ? 'dashed' : 'solid'} ${tone === 'mine' ? c.borderStrong : c.accentBorder}`,
              bgcolor: tone === 'ref' ? c.accentSoft : 'transparent',
              color: tone === 'ref' ? c.accent : c.textMuted,
            }}
          >
            {n}
          </Box>
        ))}
      </Stack>
    </Box>
  );
};

/** Рассказ как шкала времени: полоса пропорционально минутам и шаги с отметками «с какой по какую минуту». */
const Timeline = ({ script }: { script: { step: string; min: number; text: string }[] }) => {
  const { c } = useTokens();
  const total = script.reduce((a, s) => a + s.min, 0);
  const rows = script.map((s, i) => {
    const from = script.slice(0, i).reduce((a, q) => a + q.min, 0);
    return { ...s, from, to: from + s.min };
  });
  return (
    <Box>
      <Box
        aria-hidden
        sx={{
          display: 'flex',
          gap: '2px',
          height: 10,
          borderRadius: `${radius.pill}px`,
          overflow: 'hidden',
          mt: 1.5,
        }}
      >
        {rows.map((s, i) => (
          <Box
            key={i}
            title={`${s.step}: ~${s.min} мин`}
            sx={{ flex: s.min, bgcolor: c.accent, opacity: i % 2 ? 0.55 : 0.9 }}
          />
        ))}
      </Box>
      <Stack
        direction="row"
        justifyContent="space-between"
        sx={{ mt: 0.5, fontFamily: fonts.mono, fontSize: '0.72rem', color: c.textSubtle }}
      >
        <span>0 мин</span>
        <span>~{total} мин</span>
      </Stack>
      <Box component="ol" sx={{ listStyle: 'none', m: 0, mt: 1.5, p: 0 }}>
        {rows.map((s, i) => {
          const last = i === rows.length - 1;
          return (
            <Box
              component="li"
              key={i}
              sx={{
                display: 'grid',
                gridTemplateColumns: {
                  xs: '50px 18px minmax(0,1fr)',
                  sm: '64px 22px minmax(0,1fr)',
                },
                columnGap: 1,
              }}
            >
              <Typography
                sx={{
                  fontFamily: fonts.mono,
                  fontSize: '0.75rem',
                  color: c.textSubtle,
                  pt: '3px',
                  whiteSpace: 'nowrap',
                  textAlign: 'right',
                }}
              >
                {s.from}–{s.to}
              </Typography>
              <Box
                aria-hidden
                sx={{ position: 'relative', display: 'flex', justifyContent: 'center' }}
              >
                <Box
                  sx={{
                    width: 11,
                    height: 11,
                    mt: '6px',
                    borderRadius: '50%',
                    bgcolor: c.surface,
                    border: `2px solid ${c.accent}`,
                    zIndex: 1,
                  }}
                />
                {!last && (
                  <Box
                    sx={{ position: 'absolute', top: 18, bottom: -6, width: 2, bgcolor: c.border }}
                  />
                )}
              </Box>
              <Box sx={{ pb: last ? 0 : 2, minWidth: 0 }}>
                <Stack direction="row" alignItems="baseline" spacing={1} flexWrap="wrap" useFlexGap>
                  <Typography component="b" sx={{ fontWeight: 700, fontSize: '0.95rem' }}>
                    {i + 1}. {T(s.step)}
                  </Typography>
                  <Box
                    component="span"
                    sx={{
                      px: 0.75,
                      borderRadius: `${radius.pill}px`,
                      bgcolor: c.accentSoft,
                      color: c.accent,
                      fontSize: '0.72rem',
                      fontWeight: 600,
                    }}
                  >
                    ~{s.min} мин
                  </Box>
                </Stack>
                <Typography
                  sx={{ mt: 0.5, fontSize: '0.9rem', lineHeight: 1.6, color: c.textMuted }}
                >
                  {T(s.text)}
                </Typography>
              </Box>
            </Box>
          );
        })}
      </Box>
    </Box>
  );
};

/** Бит радуется копированию не чаще раза в минуту. */
let lastCopyCheer = 0;
const COPY_LINES = [
  'Конспект в буфере! Перечитай его перед интервью.',
  'Скопировал. Вставь в заметки, пригодится на разминке.',
];

const SumView = () => {
  const { L, st, go, analyze, refFor, reqScore, scnText, bk, toast, ask, reset } = useLab();
  const { c } = useTokens();
  const [copied, setCopied] = useState(false);
  const D = useMemo(() => buildSummary({ L, st, analyze, refFor }), [L, st, analyze, refFor]);
  const S = L.summary;
  const { r, ref, x } = D;
  const sc = reqScore(),
    base = analyze('base');
  const has = st.graph.nodes.length > 0;
  const goalsOk = (k: string, res: typeof r) =>
    has ? L.goals[k].filter((g) => !!g.check(res)).length : 0;
  const stepIdx = (kind: string, stage?: string) =>
    L.steps.findIndex((q) => q.kind === kind && (!stage || q.stage === stage));
  const tile = (i: number) => (i >= 0 ? () => go(i) : undefined);
  const m = r.m,
    rm = ref.r.m;
  const lat = (res: typeof r) => {
    const v = mainLatency(L, res);
    return v === null ? '—' : ms(v);
  };
  const share = (v: number, routed: boolean) => (routed ? Math.round(v * 100) + '%' : '—');
  const probs = L.problems.filter((p) => p.options && p.key);
  const BAD = S.badRow;
  const bad = (mm: typeof m) => BAD.ids.reduce((a, id) => a + (Number(mm[id]) || 0), 0);
  const okProbs = probs.filter((p) => x.choice(p.key!).ok).length;
  const baseOk = goalsOk('base', base),
    deepOk = goalsOk('deep', r);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(summaryMarkdown(L, D.script));
      toast('Конспект скопирован в Markdown.');
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
      if (Date.now() - lastCopyCheer > 60000) {
        lastCopyCheer = Date.now();
        bitSay(pickLine('sd:copy', COPY_LINES), 'cheer', { move: 'nod' });
      }
    } catch {
      toast('Не удалось скопировать: браузер не дал доступ к буферу.');
    }
  };
  const restart = async () => {
    if (
      !(await ask({
        title: 'Начать главу заново?',
        text: 'Ответы, карта и решения этой главы будут сброшены.',
        ok: 'Сбросить',
        danger: true,
      }))
    )
      return;
    reset();
    go(0);
  };

  const twoCols = {
    display: 'grid',
    gridTemplateColumns: { xs: 'minmax(0,1fr)', md: 'repeat(2, minmax(0,1fr))' },
    gap: 2,
    alignItems: 'start',
  } as const;

  return (
    <Stack spacing={2}>
      <LabCard>
        <GroupTitle first>Твой результат</GroupTitle>
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 160px), 1fr))',
            gap: 1.25,
          }}
        >
          <ResultTile
            title="Требования"
            value={st.reqChecked ? `${sc.ok} из ${sc.total}` : '—'}
            sub={st.reqChecked ? 'верных ответов' : 'не проверены'}
            ok={st.reqChecked ? (sc.ok === sc.total ? 'ok' : 'no') : null}
            onClick={tile(stepIdx('req'))}
          />
          <ResultTile
            title="Оценка нагрузки"
            value={T(S.estCard(x.d, fmt))}
            sub={T(scnText())}
            ok={null}
            onClick={tile(stepIdx('est'))}
          />
          <ResultTile
            title="Дизайн"
            value={`${baseOk} из ${L.goals.base.length}`}
            sub="целей выполнено"
            ok={baseOk === L.goals.base.length ? 'ok' : 'no'}
            onClick={tile(stepIdx('map', 'base'))}
          />
          <ResultTile
            title="Углубление"
            value={`${deepOk} из ${L.goals.deep.length}`}
            sub="целей выполнено"
            ok={deepOk === L.goals.deep.length ? 'ok' : 'no'}
            onClick={tile(stepIdx('map', 'deep'))}
          />
          <ResultTile
            title="Решения"
            value={`${okProbs} из ${probs.length}`}
            sub={bk('совпадают с книгой', 'совпадают с типовыми')}
            ok={okProbs === probs.length ? 'ok' : 'no'}
            onClick={tile(stepIdx('map', 'deep'))}
          />
        </Box>
      </LabCard>

      <Box sx={twoCols}>
        <LabCard>
          <GroupTitle first>Схема против эталона</GroupTitle>
          {!m.routed && (
            <Note lvl="bad" sx={{ mb: 1 }}>
              Схема не достроена: часть потоков не доходит до данных, поэтому метрики не считаются.
            </Note>
          )}
          <Muted small>Эталон под тот же сценарий: {T(scnText())}.</Muted>
          <DataTable
            head={['', 'Твоя', 'Эталон']}
            rows={[
              [
                'Выдерживает нагрузку',
                <Cmp
                  v={share(m.served, m.routed)}
                  better={m.routed ? m.served >= rm.served : null}
                />,
                share(rm.served, rm.routed),
              ],
              [`${mainFlowOf(L).label}, задержка`, <Cmp v={lat(r)} better={null} />, lat(ref.r)],
              [
                T(BAD.label),
                <Cmp
                  v={m.routed ? fmt(bad(m)) : '—'}
                  better={m.routed ? bad(m) <= bad(rm) : null}
                />,
                fmt(bad(rm)),
              ],
              [
                'Стоимость в месяц',
                <Cmp v={money(m.cost)} better={m.cost <= rm.cost * 1.05} />,
                money(rm.cost),
              ],
              ['Сложность', <Cmp v={dec1(m.cx)} better={m.cx <= rm.cx + 0.5} />, dec1(rm.cx)],
              ['Блоков', <Cmp v={D.mine.length} better={null} />, D.theirs.length],
            ]}
          />
          {D.onlyMine.length > 0 && (
            <Chips label="Есть только у тебя" items={D.onlyMine} tone="mine" />
          )}
          {D.onlyRef.length > 0 && (
            <Chips label="Есть в эталоне, но нет у тебя" items={D.onlyRef} tone="ref" />
          )}
          {!D.onlyMine.length && !D.onlyRef.length && (
            <Muted small sx={{ mt: 1 }}>
              Набор блоков совпадает с эталоном.
            </Muted>
          )}
        </LabCard>

        <LabCard>
          <GroupTitle first>
            {bk('Твои решения против книги', 'Твои решения против типовых')}
          </GroupTitle>
          <Stack spacing={1}>
            {probs.map((p) => {
              const q = x.choice(p.key!);
              const bestLabels = (p.options || [])
                .filter((o) => (p.best || []).includes(o.v) && !o.ext)
                .map((o) => o.label)
                .join(' или ');
              return (
                <Box
                  key={p.key}
                  data-ok={q.ok}
                  sx={{
                    border: `1px solid ${c.border}`,
                    borderLeft: `3px solid ${q.ok ? c.success : c.warning}`,
                    borderRadius: `${radius.md}px`,
                    px: 1.5,
                    py: 1,
                    fontSize: '0.875rem',
                  }}
                >
                  <Typography
                    component="b"
                    sx={{ fontWeight: 700, fontSize: '0.9rem', display: 'block' }}
                  >
                    {p.icon} {T(p.title)}
                  </Typography>
                  <Box
                    sx={{
                      mt: 0.25,
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      columnGap: 0.5,
                    }}
                  >
                    <span>Ты:</span>
                    <Box component="span" sx={{ fontWeight: 650 }}>
                      {T(q.o.label)}
                    </Box>
                    {q.ok ? (
                      <CheckRounded
                        aria-label="совпадает"
                        sx={{ fontSize: 17, color: c.success }}
                      />
                    ) : (
                      <Box component="span" sx={{ color: c.textMuted }}>
                        · {bk('в книге', 'обычно')}: {T(bestLabels)}
                      </Box>
                    )}
                  </Box>
                  <Typography
                    sx={{ mt: 0.5, fontSize: '0.8rem', color: c.textMuted, lineHeight: 1.5 }}
                  >
                    {T(q.say)}
                  </Typography>
                </Box>
              );
            })}
          </Stack>
        </LabCard>
      </Box>

      <LabCard>
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'stretch', sm: 'flex-start' }}
          spacing={1.5}
        >
          <Box sx={{ minWidth: 0 }}>
            <GroupTitle first>Рассказ на интервью с твоими цифрами</GroupTitle>
            <Muted small>
              Около {D.script.reduce((a, s) => a + s.min, 0)} минут: столько обычно и есть на
              дизайн-секцию. Рассказ меняется вместе со схемой и решениями.
            </Muted>
          </Box>
          <Button
            variant="contained"
            startIcon={copied ? <CheckRounded /> : <ContentCopyRounded />}
            onClick={() => void copy()}
            sx={{ flex: '0 0 auto', whiteSpace: 'nowrap' }}
          >
            {copied ? 'Скопировано' : 'Скопировать конспект'}
          </Button>
        </Stack>
        <Timeline script={D.script} />
      </LabCard>

      <LabCard>
        <GroupTitle first>Ключевые компромиссы</GroupTitle>
        <DataTable
          head={['Выбрали', 'Вместо', 'Почему']}
          rows={S.tradeoffs.map((t) => [
            <Box component="b" sx={{ fontWeight: 650 }}>
              {T(t.pick)}
            </Box>,
            <Box component="span" sx={{ color: c.textMuted }}>
              {T(t.alt)}
            </Box>,
            T(t.why),
          ])}
        />
      </LabCard>

      <Box sx={twoCols}>
        <LabCard>
          <GroupTitle first>Частые ошибки на интервью</GroupTitle>
          <Box
            component="ul"
            sx={{
              m: 0,
              pl: 2.25,
              fontSize: '0.9rem',
              lineHeight: 1.55,
              '& li': { my: 0.6 },
              '& li::marker': { color: c.danger },
            }}
          >
            {S.pitfalls.map((t) => (
              <li key={t}>{T(t)}</li>
            ))}
          </Box>
        </LabCard>
        <LabCard>
          <GroupTitle first>Вопросы для повторения</GroupTitle>
          <QuizList items={S.questions} />
        </LabCard>
      </Box>

      <Box>
        <Button
          color="inherit"
          startIcon={<RestartAltRounded />}
          onClick={() => void restart()}
          sx={{ color: c.textMuted }}
        >
          Начать главу заново
        </Button>
      </Box>
    </Stack>
  );
};

export const SumStep = () => {
  const { st, bk } = useLab();
  if (st.interview) return <IvLocked />;
  return (
    <>
      <StepHead
        intro={`Итог собран из того, что ты сделал на предыдущих шагах: твоя схема против эталона, твои решения против ${bk('книги', 'типовых')} и рассказ для интервью с твоими цифрами.`}
      />
      <IvResultCard />
      <SumView />
    </>
  );
};
