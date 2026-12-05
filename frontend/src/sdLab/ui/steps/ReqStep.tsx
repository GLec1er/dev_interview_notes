/**
 * Шаг «Требования»: ученик отмечает FR и NFR, жмёт «Проверить» и видит, что входит в задачу и почему.
 * Ниже справка вкладками: с чего начать, чего не берём, как FR формируют NFR, будущие FR и словарь NFR.
 * Порт reqView/bindReq из public/sd-lab/lab/lab.js.
 */
import { useMemo, useState } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import { Box, Button, Checkbox, Stack, Tooltip, Typography } from '@mui/material';
import {
  CancelOutlined,
  CheckCircle,
  CheckCircleOutline,
  Close,
  LinkRounded,
  RadioButtonUnchecked,
  ReplayRounded,
  TaskAltRounded,
} from '@mui/icons-material';
import { radius, useTokens } from '../../../theme/tokens';
import { useLab } from '../useLab';
import { GroupTitle, LabCard, Muted, Note, StepHead, T, TabCard } from '../kit';
import type { Nfr, ReqItem } from '../labTypes';
import { CardGrid, DefList, Pill, Tile } from './common';
import { useJump } from './helpers';

type Mark = 'ok' | 'miss' | 'wrong' | 'skip';
const LVL = ['', 'влияет', 'определяет'] as const;

const MARK: Record<Mark, { text: string; icon: ReactNode }> = {
  ok: { text: 'входит', icon: <CheckCircle /> },
  miss: { text: 'пропущено', icon: <RadioButtonUnchecked /> },
  wrong: { text: 'вне рамок', icon: <CancelOutlined /> },
  skip: { text: 'верно, вне рамок', icon: <CheckCircleOutline /> },
};

export const ReqStep = () => {
  const { L, st, setSt, reqScore } = useLab();
  const { c } = useTokens();
  const jump = useJump();
  const [tab, setTab] = useState<string>();
  const R = L.requirements;
  const N = useMemo(
    () => Object.fromEntries((R.nfr || []).map((n) => [n.id, n])) as Record<string, Nfr>,
    [R],
  );
  const sc = reqScore();

  const state = (it: ReqItem, key: string): Mark | null => {
    if (!st.reqChecked) return null;
    const on = !!st.req[key];
    if (it.in) return on ? 'ok' : 'miss';
    return on ? 'wrong' : 'skip';
  };
  const tone: Record<Mark, { border: string; bg: string; fg: string }> = {
    ok: { border: c.success, bg: c.successSoft, fg: c.success },
    miss: { border: c.warning, bg: c.warningSoft, fg: c.warning },
    wrong: { border: c.danger, bg: c.dangerSoft, fg: c.danger },
    skip: { border: c.border, bg: 'transparent', fg: c.textMuted },
  };

  const toNfr = (id: string) => (e: MouseEvent) => {
    // чип лежит внутри <label>: без preventDefault клик переключил бы чекбокс
    e.preventDefault();
    e.stopPropagation();
    jump('nfr-' + id, { open: () => setTab('nfr') });
  };
  const chip = (id: string, bad?: boolean, full?: boolean) => {
    const n = N[id];
    if (!n) return null;
    return (
      <Pill
        key={id}
        onClick={toNfr(id)}
        title={T(n.what)}
        color={bad ? c.danger : c.warning}
        soft={bad ? c.dangerSoft : c.warningSoft}
      >
        {T(n.name)}
        {full ? ` · ${n.en}` : ''}
      </Pill>
    );
  };

  const toggle = (key: string, on: boolean) =>
    setSt((s) => ({ ...s, req: { ...s.req, [key]: on } }));
  const check = () => setSt((s) => ({ ...s, reqChecked: !s.reqChecked }));

  // ---------- вкладки справки ----------
  const S = R.start;
  const frs = R.groups.flatMap((g) => g.items).filter((it) => it.shapes);
  const cols = (R.nfr || [])
    .map((n) => n.id)
    .filter((id) => frs.some((it) => it.shapes!.some((x) => x[0] === id)));

  const startTab = S && {
    id: 'start',
    label: S.title,
    content: (
      <>
        <Typography sx={{ lineHeight: 1.6, mb: 1.5 }}>{T(S.text)}</Typography>
        <Box
          component="ol"
          sx={{
            listStyle: 'none',
            m: 0,
            p: 0,
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))',
            gap: 1,
          }}
        >
          {S.chain.map((x, i) => (
            <Tile key={x.t} sx={{ display: 'flex', gap: 1.25 }}>
              <Box
                component="span"
                sx={{
                  flex: '0 0 auto',
                  width: 22,
                  height: 22,
                  borderRadius: '50%',
                  bgcolor: c.accent,
                  color: c.onAccent,
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  display: 'grid',
                  placeItems: 'center',
                }}
              >
                {i + 1}
              </Box>
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ fontWeight: 600, fontSize: '0.9rem' }}>{T(x.t)}</Typography>
                <Muted small>{T(x.d)}</Muted>
              </Box>
            </Tile>
          ))}
        </Box>
      </>
    ),
  };

  const skipTab = S && {
    id: 'skip',
    label: 'Чего не берём',
    n: S.skip.length,
    content: (
      <>
        <GroupTitle first>
          {T(S.skipTitle || 'Чего не берём, потому что нагрузка маленькая')}
        </GroupTitle>
        <CardGrid min={240} gap={1}>
          {S.skip.map((x) => (
            <Tile key={x.t} dashed sx={{ py: 1.25 }}>
              <Stack direction="row" spacing={0.75} alignItems="flex-start">
                <Close sx={{ fontSize: 18, color: c.danger, mt: '2px' }} />
                <Box sx={{ minWidth: 0 }}>
                  <Typography sx={{ fontWeight: 600, fontSize: '0.9rem' }}>{T(x.t)}</Typography>
                  <Muted small>{T(x.d)}</Muted>
                </Box>
              </Stack>
            </Tile>
          ))}
        </CardGrid>
        <Muted sx={{ mt: 1.5 }}>{T(S.revisit)}</Muted>
      </>
    ),
  };

  const cell = {
    px: 1,
    py: 0.75,
    borderBottom: `1px solid ${c.border}`,
    fontSize: '0.8rem',
    textAlign: 'center' as const,
    verticalAlign: 'middle' as const,
  };
  const mapTab = frs.length > 0 && {
    id: 'frmap',
    label: 'Как FR формируют NFR',
    content: st.reqChecked ? (
      <>
        <Muted>
          NFR не берутся из воздуха: каждое вырастает из конкретного действия пользователя.
          «Определяет» значит, что без этого FR требование было бы слабее или не нужно вовсе. Наведи
          на клетку, чтобы увидеть причину.
        </Muted>
        <Box sx={{ overflowX: 'auto', my: 1.5 }}>
          <Box component="table" sx={{ borderCollapse: 'collapse', width: '100%' }}>
            <Box component="thead">
              <Box component="tr">
                <Box
                  component="th"
                  sx={{
                    ...cell,
                    textAlign: 'left',
                    minWidth: 180,
                    color: c.textSubtle,
                    fontWeight: 600,
                  }}
                >
                  FR
                </Box>
                {cols.map((id) => (
                  <Box
                    component="th"
                    key={id}
                    sx={{ ...cell, color: c.textSubtle, fontWeight: 600, whiteSpace: 'nowrap' }}
                  >
                    {T(N[id].name)}
                  </Box>
                ))}
              </Box>
            </Box>
            <Box component="tbody">
              {frs.map((it) => (
                <Box component="tr" key={it.text}>
                  <Box component="td" sx={{ ...cell, textAlign: 'left' }}>
                    {T(it.text)}
                  </Box>
                  {cols.map((id) => {
                    const x = it.shapes!.find((q) => q[0] === id);
                    if (!x) return <Box component="td" key={id} sx={cell} />;
                    return (
                      <Tooltip key={id} title={T(x[2])} enterTouchDelay={0} arrow>
                        <Box
                          component="td"
                          tabIndex={0}
                          aria-label={`${N[id].name}: ${LVL[x[1]]}. ${x[2]}`}
                          sx={{
                            ...cell,
                            cursor: 'help',
                            whiteSpace: 'nowrap',
                            ...(x[1] === 2
                              ? { bgcolor: c.warning, color: c.onAccent, fontWeight: 650 }
                              : { bgcolor: c.warningSoft }),
                          }}
                        >
                          {LVL[x[1]]}
                        </Box>
                      </Tooltip>
                    );
                  })}
                </Box>
              ))}
            </Box>
          </Box>
        </Box>
        <CardGrid min={340}>
          {frs.map((it) => (
            <Tile key={it.text}>
              <Typography sx={{ fontWeight: 600, fontSize: '0.92rem' }}>{T(it.text)}</Typography>
              {it.to && (
                <Muted small sx={{ mt: 0.25 }}>
                  → {T(it.to)}
                </Muted>
              )}
              <Box
                component="ul"
                sx={{ listStyle: 'none', m: 0, mt: 1, p: 0, fontSize: '0.85rem', lineHeight: 1.55 }}
              >
                {it.shapes!.map((x) => (
                  <Box component="li" key={x[0]} sx={{ my: 0.9 }}>
                    {chip(x[0])}
                    <Box
                      component="em"
                      sx={{
                        fontStyle: 'normal',
                        fontSize: '0.72rem',
                        mx: 0.75,
                        color: x[1] === 2 ? c.warning : c.textSubtle,
                        fontWeight: x[1] === 2 ? 650 : 500,
                      }}
                    >
                      {LVL[x[1]]}
                    </Box>
                    {T(x[2])}
                  </Box>
                ))}
              </Box>
            </Tile>
          ))}
        </CardGrid>
      </>
    ) : (
      <Note icon={<LinkRounded sx={{ fontSize: 18, color: c.info }} />}>
        После «Проверить» здесь откроется карта: какое FR формирует какое NFR и почему.
      </Note>
    ),
  };

  const futTab = R.future && {
    id: 'fut',
    label: 'Будущие FR, которые ломают NFR',
    n: R.future.length,
    content: (
      <>
        <Muted sx={{ mb: 1.5 }}>
          Архитектура верна, пока верны требования. Бизнес добавляет одну «простую» функцию, и
          задержка, ожидание, доступность или согласованность перестают держаться. На интервью это
          хороший ответ на вопрос «что изменится, если…».
        </Muted>
        <CardGrid min={340}>
          {R.future.map((f) => (
            <Tile key={f.fr} sx={{ borderColor: c.dangerSoft, borderTop: `3px solid ${c.danger}` }}>
              <Typography sx={{ fontWeight: 600, fontSize: '0.92rem' }}>{T(f.fr)}</Typography>
              <Stack
                direction="row"
                flexWrap="wrap"
                useFlexGap
                spacing={0.5}
                alignItems="center"
                sx={{ mt: 0.75, fontSize: '0.75rem', color: c.textSubtle }}
              >
                <span>ломает:</span>
                {f.breaks.map((id) => chip(id, true))}
              </Stack>
              <DefList
                items={[
                  ['Сейчас держит', T(f.now)],
                  ['Что ломается', T(f.why)],
                  ['Что придётся добавить', T(f.fix)],
                ]}
              />
            </Tile>
          ))}
        </CardGrid>
      </>
    ),
  };

  const nfrTab = R.nfr && {
    id: 'nfr',
    label: 'Понятия NFR',
    n: R.nfr.length,
    content: (
      <>
        <Muted sx={{ mb: 1.5 }}>
          Подсвечены свойства, которые решают эту главу. Остальные тоже стоит назвать на интервью
          хотя бы одной фразой.
        </Muted>
        <CardGrid min={280}>
          {R.nfr.map((n) => (
            <Tile
              key={n.id}
              id={'nfr-' + n.id}
              sx={n.key ? { borderColor: c.warning, bgcolor: c.warningSoft } : undefined}
            >
              <Stack
                direction="row"
                alignItems="baseline"
                flexWrap="wrap"
                useFlexGap
                spacing={0.75}
              >
                <Typography sx={{ fontWeight: 650, fontSize: '0.95rem' }}>{T(n.name)}</Typography>
                <Typography component="span" sx={{ color: c.textSubtle, fontSize: '0.8rem' }}>
                  {n.en}
                </Typography>
                {n.key && (
                  <Box
                    component="span"
                    sx={{
                      ml: 'auto',
                      px: 0.9,
                      py: 0.1,
                      borderRadius: `${radius.pill}px`,
                      bgcolor: c.warning,
                      color: c.onAccent,
                      fontSize: '0.7rem',
                      fontWeight: 650,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    важно здесь
                  </Box>
                )}
              </Stack>
              <Typography sx={{ fontSize: '0.88rem', lineHeight: 1.55, mt: 0.75 }}>
                {T(n.what)}
              </Typography>
              <DefList
                items={[
                  ['Как меряют', T(n.metric)],
                  ['На что влияет', T(n.drives)],
                  ['В этой главе', T(n.here)],
                ]}
              />
            </Tile>
          ))}
        </CardGrid>
      </>
    ),
  };

  const tabs = [startTab, skipTab, mapTab, futTab, nfrTab];

  return (
    <Box>
      <StepHead intro={R.intro} />

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))',
          gap: 2,
          mb: 2,
        }}
      >
        {R.groups.map((g, gi) => (
          <LabCard key={g.title}>
            <GroupTitle
              first
              sx={{ textTransform: 'none', letterSpacing: 0, fontSize: '0.95rem', color: c.text }}
            >
              {T(g.title)}
              {g.q && (
                <Box component="span" sx={{ color: c.textSubtle, fontWeight: 500 }}>
                  {' '}
                  · {T(g.q)}
                </Box>
              )}
            </GroupTitle>
            {g.desc && (
              <Muted small sx={{ mb: 1.5 }}>
                {T(g.desc)}
              </Muted>
            )}
            <Stack spacing={1}>
              {g.items.map((it, ii) => {
                const k = gi + '.' + ii,
                  s = state(it, k),
                  on = !!st.req[k],
                  n = it.nfr ? N[it.nfr] : undefined,
                  t = s ? tone[s] : null;
                return (
                  <Box
                    component="label"
                    key={k}
                    data-state={s || undefined}
                    sx={{
                      display: 'flex',
                      gap: 1,
                      alignItems: 'flex-start',
                      border: `1px solid ${t ? t.border : on ? c.accent : c.border}`,
                      bgcolor: t ? t.bg : on ? c.accentSoft : 'transparent',
                      opacity: s === 'skip' ? 0.78 : 1,
                      borderRadius: `${radius.lg}px`,
                      p: 1.25,
                      pl: 0.5,
                      cursor: 'pointer',
                      transition: 'border-color .15s, background-color .15s, transform .15s',
                      '&:hover': {
                        borderColor: t ? t.border : c.accent,
                        transform: 'translateY(-1px)',
                      },
                    }}
                  >
                    <Checkbox
                      size="small"
                      checked={on}
                      onChange={(e) => toggle(k, e.target.checked)}
                      sx={{ p: 0.5, mt: '-2px' }}
                      slotProps={{ input: { 'aria-label': it.text } }}
                    />
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      {n && <Box sx={{ mb: 0.5 }}>{chip(n.id, false, true)}</Box>}
                      <Typography sx={{ fontWeight: 600, fontSize: '0.92rem', lineHeight: 1.45 }}>
                        {T(it.text)}
                      </Typography>
                      {s && t && (
                        <Typography
                          component="div"
                          sx={{ mt: 0.5, fontSize: '0.83rem', lineHeight: 1.5, color: c.textMuted }}
                        >
                          <Box
                            component="span"
                            sx={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 0.4,
                              fontWeight: 650,
                              color: t.fg,
                              verticalAlign: 'top',
                              mr: 0.5,
                              '& svg': { fontSize: 15 },
                            }}
                          >
                            {MARK[s].icon}
                            {MARK[s].text}.
                          </Box>
                          {T(it.why)}
                          {it.to && it.in && <Box sx={{ mt: 0.25 }}>→ {T(it.to)}</Box>}
                        </Typography>
                      )}
                    </Box>
                  </Box>
                );
              })}
            </Stack>
          </LabCard>
        ))}
      </Box>

      <LabCard sx={{ mb: 2 }}>
        <Stack direction="row" alignItems="center" flexWrap="wrap" useFlexGap spacing={1.5}>
          <Button
            variant={st.reqChecked ? 'outlined' : 'contained'}
            onClick={check}
            startIcon={st.reqChecked ? <ReplayRounded /> : <TaskAltRounded />}
            sx={{ textTransform: 'none', fontWeight: 600 }}
          >
            {st.reqChecked ? 'Скрыть ответы' : 'Проверить'}
          </Button>
          {st.reqChecked && (
            <Box
              role="status"
              sx={{ display: 'flex', alignItems: 'center', gap: 1.25, minWidth: 0 }}
            >
              <Typography sx={{ fontWeight: 650, fontVariantNumeric: 'tabular-nums' }}>
                Верно {sc.ok} из {sc.total}
              </Typography>
              <Box
                sx={{
                  width: 120,
                  height: 6,
                  borderRadius: 3,
                  bgcolor: c.surface2,
                  overflow: 'hidden',
                }}
                aria-hidden
              >
                <Box
                  sx={{
                    height: 1,
                    width: `${(sc.ok / Math.max(1, sc.total)) * 100}%`,
                    bgcolor: sc.ok === sc.total ? c.success : c.accent,
                    transition: 'width .3s',
                  }}
                />
              </Box>
            </Box>
          )}
        </Stack>
        {st.reqChecked && <Note sx={{ mt: 1.5 }}>{T(R.conclusion)}</Note>}
      </LabCard>

      {tabs.some(Boolean) && <TabCard store="req" tabs={tabs} value={tab} onChange={setTab} />}
    </Box>
  );
};
