import React, { useEffect, useRef, useState } from 'react';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Box,
  Chip,
  Drawer,
  IconButton,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  ArrowForward,
  Close,
  ContentCopy,
  ExpandMore,
  Check,
  SubdirectoryArrowRight,
} from '@mui/icons-material';
import { fonts, radius, useTokens } from '../../../theme/tokens';
import {
  KIND_LABEL,
  accessColors,
  readable,
  kindColors,
  type Column,
  type Details,
  type EdgeFacts,
  type Endpoint,
  type Kind,
  type Section,
} from './types';

export interface LinkRef {
  /** id, на который переходим по клику (блок или `e:from>to`). */
  target: string;
  title: string;
  kind: Kind;
  direction: 'in' | 'out';
  label?: string;
}

export type DrawerItem =
  | { type: 'node'; id: string; details: Details; links: LinkRef[] }
  | {
      type: 'edge';
      from: { id: string; title: string; kind: Kind };
      to: { id: string; title: string; kind: Kind };
      label?: string;
      dashed?: boolean;
      facts: EdgeFacts;
    };

interface Props {
  item: DrawerItem | null;
  onClose: () => void;
  onNavigate: (id: string) => void;
  /** Имя таблицы → id блока на схеме данных (для перехода по FK). */
  tableIds?: Record<string, string>;
  /** Отступ сверху: под шапкой сайта или 0 в полноэкранном режиме. */
  top: number;
}

export const DRAWER_WIDTH = 600;

const CopyButton: React.FC<{ text: string }> = ({ text }) => {
  const [done, setDone] = useState(false);
  return (
    <Tooltip title={done ? 'Скопировано' : 'Скопировать путь'}>
      <IconButton
        size="small"
        aria-label={`Скопировать ${text}`}
        onClick={() => {
          void navigator.clipboard?.writeText(text).then(() => {
            setDone(true);
            setTimeout(() => setDone(false), 1200);
          });
        }}
        sx={{ p: 0.5 }}
      >
        {done ? <Check sx={{ fontSize: 15 }} /> : <ContentCopy sx={{ fontSize: 15 }} />}
      </IconButton>
    </Tooltip>
  );
};

const Mono: React.FC<{ children: React.ReactNode; muted?: boolean }> = ({ children, muted }) => {
  const { c } = useTokens();
  return (
    <Box
      component="span"
      sx={{
        fontFamily: fonts.mono,
        fontSize: 12.5,
        color: muted ? c.textMuted : c.text,
        wordBreak: 'break-word',
      }}
    >
      {children}
    </Box>
  );
};

const AccessChip: React.FC<{ access: string }> = ({ access }) => {
  const { c } = useTokens();
  const col = accessColors(c, access);
  return (
    <Box
      component="span"
      sx={{
        fontFamily: fonts.mono,
        fontSize: 11,
        px: 0.75,
        py: 0.125,
        borderRadius: `${radius.xs}px`,
        color: col.fg,
        backgroundColor: col.bg,
        whiteSpace: 'nowrap',
      }}
    >
      {col.label}
    </Box>
  );
};

const METHOD_COLOR: Record<string, 'info' | 'success' | 'warning' | 'danger'> = {
  GET: 'info',
  POST: 'success',
  PUT: 'warning',
  PATCH: 'warning',
  DELETE: 'danger',
};

const EndpointsTable: React.FC<{ endpoints: Endpoint[] }> = ({ endpoints }) => {
  const { c } = useTokens();
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column' }}>
      {endpoints.map((e, i) => {
        const tone = METHOD_COLOR[e.method.toUpperCase()] ?? 'info';
        return (
          <Box
            key={`${e.method}-${e.path}-${i}`}
            sx={{
              display: 'grid',
              gridTemplateColumns: '64px minmax(0, 1fr) auto',
              columnGap: 1.25,
              rowGap: 0.25,
              alignItems: 'baseline',
              py: 0.9,
              borderTop: i ? `1px solid ${c.border}` : 'none',
            }}
          >
            <Box
              component="span"
              sx={{
                fontFamily: fonts.mono,
                fontSize: 11.5,
                fontWeight: 700,
                color: readable(c[tone]),
              }}
            >
              {e.method.toUpperCase()}
            </Box>
            <Mono>{e.path || '/'}</Mono>
            <AccessChip access={e.access} />
            {e.what && (
              <Typography
                sx={{ gridColumn: '2 / 4', fontSize: 13, color: c.textMuted, lineHeight: 1.45 }}
              >
                {e.what}
              </Typography>
            )}
          </Box>
        );
      })}
    </Box>
  );
};

const ColumnsTable: React.FC<{
  columns: Column[];
  constraints?: string[];
  tableIds?: Record<string, string>;
  onNavigate: (id: string) => void;
}> = ({ columns, constraints, tableIds, onNavigate }) => {
  const { c } = useTokens();
  return (
    <Box>
      {columns.map((col, i) => {
        const target = col.fk?.split('.')[0];
        const targetId = target ? tableIds?.[target] : undefined;
        return (
          <Box
            key={col.name}
            sx={{
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1.1fr) minmax(0, 1fr)',
              columnGap: 1.5,
              py: 0.8,
              borderTop: i ? `1px solid ${c.border}` : 'none',
            }}
          >
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.75,
                flexWrap: 'wrap',
                minWidth: 0,
              }}
            >
              <Mono>{col.name}</Mono>
              {col.pk && (
                <Chip
                  label="PK"
                  size="small"
                  sx={{
                    height: 18,
                    fontSize: 10,
                    fontWeight: 700,
                    color: readable(c.warning),
                    backgroundColor: c.warningSoft,
                  }}
                />
              )}
              {col.unique && !col.pk && (
                <Chip
                  label="UQ"
                  size="small"
                  sx={{ height: 18, fontSize: 10, color: c.info, backgroundColor: c.infoSoft }}
                />
              )}
              {col.indexed && !col.pk && !col.unique && (
                <Chip
                  label="IDX"
                  size="small"
                  sx={{ height: 18, fontSize: 10, color: c.textMuted, backgroundColor: c.surface2 }}
                />
              )}
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Mono muted>
                {col.type}
                {col.nullable ? ' · null' : ''}
              </Mono>
            </Box>
            {col.fk && (
              <Box sx={{ gridColumn: '1 / 3', mt: 0.25 }}>
                <Box
                  component={targetId ? 'button' : 'span'}
                  type={targetId ? 'button' : undefined}
                  onClick={targetId ? () => onNavigate(targetId) : undefined}
                  sx={{
                    all: 'unset',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 0.5,
                    fontFamily: fonts.mono,
                    fontSize: 12,
                    color: c.accent,
                    cursor: targetId ? 'pointer' : 'default',
                    '&:hover': targetId ? { textDecoration: 'underline' } : undefined,
                    '&:focus-visible': { outline: `2px solid ${c.accent}`, outlineOffset: 2 },
                  }}
                >
                  <SubdirectoryArrowRight sx={{ fontSize: 14 }} /> FK → {col.fk}
                </Box>
              </Box>
            )}
            {col.note && (
              <Typography
                sx={{
                  gridColumn: '1 / 3',
                  fontSize: 12.5,
                  color: c.textMuted,
                  mt: 0.25,
                  lineHeight: 1.45,
                }}
              >
                {col.note}
              </Typography>
            )}
          </Box>
        );
      })}
      {constraints && constraints.length > 0 && (
        <Box sx={{ mt: 1.5, pt: 1.5, borderTop: `1px dashed ${c.borderStrong}` }}>
          <Typography
            variant="overline"
            sx={{ color: c.textMuted, display: 'block', lineHeight: 1.6 }}
          >
            Индексы и ограничения
          </Typography>
          {constraints.map((x) => (
            <Box key={x} sx={{ py: 0.3 }}>
              <Mono muted>{x}</Mono>
            </Box>
          ))}
        </Box>
      )}
    </Box>
  );
};

const SimpleTable: React.FC<{ head: string[]; rows: string[][]; mono?: number[] }> = ({
  head,
  rows,
  mono = [],
}) => {
  const { c } = useTokens();
  const isAccess = (h: string) => h === 'Доступ';
  return (
    <Box sx={{ overflowX: 'auto' }}>
      <Box component="table" sx={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
        <thead>
          <tr>
            {head.map((h) => (
              <Box
                component="th"
                key={h}
                sx={{
                  textAlign: 'left',
                  fontWeight: 600,
                  fontSize: 11,
                  textTransform: 'uppercase',
                  letterSpacing: '.04em',
                  color: c.textMuted,
                  pb: 0.75,
                  pr: 1.5,
                  whiteSpace: 'nowrap',
                }}
              >
                {h}
              </Box>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((cell, j) => (
                <Box
                  component="td"
                  key={j}
                  sx={{
                    verticalAlign: 'top',
                    borderTop: `1px solid ${c.border}`,
                    py: 0.8,
                    pr: 1.5,
                    color: j === 0 ? c.text : c.textMuted,
                    lineHeight: 1.45,
                    fontFamily: mono.includes(j) ? fonts.mono : undefined,
                    fontSize: mono.includes(j) ? 12.5 : 13,
                    wordBreak: 'break-word',
                    minWidth: j === 0 ? 120 : undefined,
                  }}
                >
                  {isAccess(head[j]) ? <AccessChip access={cell} /> : cell}
                </Box>
              ))}
            </tr>
          ))}
        </tbody>
      </Box>
    </Box>
  );
};

const sectionCount = (s: Section): number => {
  switch (s.kind) {
    case 'endpoints':
      return s.endpoints.length;
    case 'columns':
      return s.columns.length;
    case 'table':
      return s.rows.length;
    default:
      return s.items.length;
  }
};

const SectionView: React.FC<{
  section: Section;
  tableIds?: Record<string, string>;
  onNavigate: (id: string) => void;
}> = ({ section, tableIds, onNavigate }) => {
  const { c } = useTokens();
  const [open, setOpen] = useState(!!section.open);
  return (
    <Accordion
      disableGutters
      expanded={open}
      onChange={(_, v) => setOpen(v)}
      slotProps={{ transition: { unmountOnExit: true } }}
      sx={{
        border: `1px solid ${c.border}`,
        borderRadius: `${radius.md}px !important`,
        backgroundColor: c.surface,
        boxShadow: 'none',
        '&:before': { display: 'none' },
        mb: 1,
      }}
    >
      <AccordionSummary
        expandIcon={<ExpandMore />}
        sx={{
          minHeight: 48,
          '& .MuiAccordionSummary-content': { my: 1, gap: 1, alignItems: 'center', minWidth: 0 },
        }}
      >
        <Typography
          sx={{
            fontWeight: 600,
            fontSize: 14,
            fontFamily: section.kind === 'endpoints' ? fonts.mono : undefined,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {section.title}
        </Typography>
        {section.kind === 'endpoints' && section.caption && (
          <Typography
            sx={{
              fontFamily: fonts.mono,
              fontSize: 12,
              color: c.textMuted,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {section.caption}
          </Typography>
        )}
        <Box
          component="span"
          sx={{
            ml: 'auto',
            mr: 1,
            fontSize: 11,
            fontFamily: fonts.mono,
            px: 0.75,
            borderRadius: `${radius.xs}px`,
            backgroundColor: c.surface2,
            color: c.textMuted,
            flexShrink: 0,
          }}
        >
          {sectionCount(section)}
        </Box>
      </AccordionSummary>
      <AccordionDetails sx={{ pt: 0, pb: 1.5 }}>
        {section.kind === 'list' && (
          <Box
            component="ul"
            sx={{ m: 0, pl: 2.25, '& li': { mb: 0.6, fontSize: 13.5, lineHeight: 1.5 } }}
          >
            {section.items.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </Box>
        )}
        {section.kind === 'steps' && (
          <Box component="ol" sx={{ m: 0, p: 0, listStyle: 'none', counterReset: 'step' }}>
            {section.items.map((x, i) => (
              <Box
                component="li"
                key={x}
                sx={{ display: 'flex', gap: 1.25, py: 0.6, alignItems: 'flex-start' }}
              >
                <Box
                  sx={{
                    flexShrink: 0,
                    width: 22,
                    height: 22,
                    borderRadius: '50%',
                    display: 'grid',
                    placeItems: 'center',
                    fontSize: 11,
                    fontWeight: 700,
                    backgroundColor: c.accentSoft,
                    color: c.accent,
                  }}
                >
                  {i + 1}
                </Box>
                <Typography sx={{ fontSize: 13.5, lineHeight: 1.5, pt: 0.15 }}>{x}</Typography>
              </Box>
            ))}
          </Box>
        )}
        {section.kind === 'table' && (
          <SimpleTable head={section.head} rows={section.rows} mono={section.mono} />
        )}
        {section.kind === 'endpoints' && <EndpointsTable endpoints={section.endpoints} />}
        {section.kind === 'columns' && (
          <ColumnsTable
            columns={section.columns}
            constraints={section.constraints}
            tableIds={tableIds}
            onNavigate={onNavigate}
          />
        )}
      </AccordionDetails>
    </Accordion>
  );
};

const Overline: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { c } = useTokens();
  return (
    <Typography
      variant="overline"
      sx={{ color: c.textMuted, display: 'block', mb: 0.75, mt: 2.5, lineHeight: 1.5 }}
    >
      {children}
    </Typography>
  );
};

const NodeBody: React.FC<{
  item: Extract<DrawerItem, { type: 'node' }>;
  onNavigate: (id: string) => void;
  tableIds?: Record<string, string>;
}> = ({ item, onNavigate, tableIds }) => {
  const { c } = useTokens();
  const d = item.details;
  return (
    <>
      <Typography sx={{ color: c.textMuted, fontSize: 14.5, lineHeight: 1.6 }}>
        {d.summary}
      </Typography>

      {d.points && d.points.length > 0 && (
        <Box
          component="ul"
          sx={{ m: 0, mt: 1.5, pl: 2.5, '& li': { mb: 0.75, fontSize: 14, lineHeight: 1.55 } }}
        >
          {d.points.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </Box>
      )}

      {d.notes && d.notes.length > 0 && (
        <Box
          sx={{
            mt: 2,
            borderLeft: `3px solid ${c.warning}`,
            backgroundColor: c.warningSoft,
            borderRadius: `${radius.sm}px`,
            p: 1.5,
          }}
        >
          <Typography
            variant="overline"
            sx={{ color: readable(c.warning), display: 'block', lineHeight: 1.5, mb: 0.5 }}
          >
            Обратить внимание
          </Typography>
          {d.notes.map((n) => (
            <Typography key={n} sx={{ fontSize: 13.5, lineHeight: 1.55, '& + &': { mt: 0.75 } }}>
              {n}
            </Typography>
          ))}
        </Box>
      )}

      {d.sections && d.sections.length > 0 && (
        <>
          <Overline>Подробности</Overline>
          {d.sections.map((s) => (
            <SectionView
              key={`${item.id}-${s.title}`}
              section={s}
              tableIds={tableIds}
              onNavigate={onNavigate}
            />
          ))}
        </>
      )}

      {item.links.length > 0 && (
        <>
          <Overline>Связи ({item.links.length})</Overline>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
            {item.links.map((l) => {
              const col = kindColors(c, l.kind);
              return (
                <Box
                  key={`${l.direction}-${l.target}`}
                  component="button"
                  type="button"
                  onClick={() => onNavigate(l.target)}
                  sx={{
                    all: 'unset',
                    boxSizing: 'border-box',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1.25,
                    px: 1.5,
                    py: 1,
                    borderRadius: `${radius.md}px`,
                    border: `1px solid ${c.border}`,
                    cursor: 'pointer',
                    '&:hover': { borderColor: col.fg, backgroundColor: col.bg },
                    '&:focus-visible': { outline: `2px solid ${c.accent}`, outlineOffset: 2 },
                  }}
                >
                  <Box
                    component="span"
                    sx={{
                      fontFamily: fonts.mono,
                      fontSize: 11,
                      color: c.textMuted,
                      width: 48,
                      flexShrink: 0,
                    }}
                  >
                    {l.direction === 'out' ? 'исход.' : 'вход.'}
                  </Box>
                  <Box
                    sx={{
                      width: 8,
                      height: 8,
                      borderRadius: '2px',
                      backgroundColor: col.fg,
                      flexShrink: 0,
                    }}
                  />
                  <Typography sx={{ fontWeight: 600, fontSize: 14, minWidth: 0 }}>
                    {l.title}
                  </Typography>
                  {l.label && (
                    <Box
                      component="span"
                      sx={{
                        fontFamily: fonts.mono,
                        fontSize: 12,
                        color: c.textMuted,
                        minWidth: 0,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {l.label}
                    </Box>
                  )}
                  <ArrowForward
                    sx={{ fontSize: 16, ml: 'auto', color: c.textMuted, flexShrink: 0 }}
                  />
                </Box>
              );
            })}
          </Box>
        </>
      )}

      {d.files && d.files.length > 0 && (
        <>
          <Overline>Где смотреть в коде</Overline>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
            {d.files.map((f) => (
              <Box
                key={f}
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 1,
                  pl: 1.25,
                  pr: 0.5,
                  py: 0.25,
                  borderRadius: `${radius.sm}px`,
                  backgroundColor: c.surface2,
                }}
              >
                <Box
                  component="code"
                  sx={{
                    fontFamily: fonts.mono,
                    fontSize: 12.5,
                    color: c.text,
                    wordBreak: 'break-all',
                    flex: 1,
                  }}
                >
                  {f}
                </Box>
                <CopyButton text={f} />
              </Box>
            ))}
          </Box>
        </>
      )}
    </>
  );
};

export const DetailsDrawer: React.FC<Props> = ({ item, onClose, onNavigate, tableIds, top }) => {
  const { c } = useTokens();
  const kind: Kind | null = item
    ? item.type === 'node'
      ? item.details.kind
      : item.from.kind
    : null;
  const col = kind ? kindColors(c, kind) : null;
  const itemKey = item ? (item.type === 'node' ? item.id : `${item.from.id}>${item.to.id}`) : null;

  /* Фокус: при открытии — на заголовок панели, при закрытии — обратно туда, откуда открыли. */
  const heading = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const prevKey = useRef<string | null>(null);
  useEffect(() => {
    if (itemKey && !prevKey.current) {
      const active = document.activeElement;
      returnFocus.current =
        active instanceof HTMLElement || active instanceof SVGElement
          ? (active as HTMLElement)
          : null;
    }
    if (itemKey) heading.current?.focus({ preventScroll: true });
    else if (prevKey.current && returnFocus.current?.isConnected)
      returnFocus.current.focus({ preventScroll: true });
    prevKey.current = itemKey;
  }, [itemKey]);

  return (
    <Drawer
      anchor="right"
      variant="persistent"
      open={!!item}
      slotProps={{
        paper: {
          sx: {
            top,
            height: `calc(100% - ${top}px)`,
            width: { xs: '100%', sm: DRAWER_WIDTH },
            borderLeft: `1px solid ${c.border}`,
            backgroundColor: c.bg,
            boxShadow: '-12px 0 32px rgba(0,0,0,.12)',
          },
          role: 'complementary',
          'aria-labelledby': 'arch-drawer-title',
        },
      }}
    >
      {item && col && (
        <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
          <Box
            sx={{
              position: 'sticky',
              top: 0,
              zIndex: 1,
              px: 3,
              pt: 2.5,
              pb: 2,
              borderBottom: `1px solid ${c.border}`,
              backgroundColor: c.bg,
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
              <Chip
                size="small"
                label={item.type === 'edge' ? 'Связь' : KIND_LABEL[item.details.kind]}
                sx={{ color: col.text, backgroundColor: col.bg, fontWeight: 600 }}
              />
              <IconButton aria-label="Закрыть" onClick={onClose} size="small" sx={{ ml: 'auto' }}>
                <Close fontSize="small" />
              </IconButton>
            </Box>
            <Box
              ref={heading}
              id="arch-drawer-title"
              tabIndex={-1}
              aria-label={
                item.type === 'node'
                  ? item.details.title
                  : `Связь ${item.from.title} → ${item.to.title}`
              }
              sx={{ outline: 'none' }}
            >
              {item.type === 'node' ? (
                <Typography
                  variant="h6"
                  component="h2"
                  sx={{ fontSize: 22, lineHeight: 1.25, wordBreak: 'break-word' }}
                >
                  {item.details.title}
                </Typography>
              ) : (
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                  {[item.from, item.to].map((n, i) => (
                    <React.Fragment key={n.id}>
                      {i === 1 && <ArrowForward sx={{ color: c.textMuted }} />}
                      <Box
                        component="button"
                        type="button"
                        onClick={() => onNavigate(n.id)}
                        sx={{
                          all: 'unset',
                          cursor: 'pointer',
                          fontSize: 20,
                          fontWeight: 650,
                          borderBottom: `2px solid ${kindColors(c, n.kind).fg}`,
                          '&:hover': { color: kindColors(c, n.kind).fg },
                          '&:focus-visible': { outline: `2px solid ${c.accent}`, outlineOffset: 2 },
                        }}
                      >
                        {n.title}
                      </Box>
                    </React.Fragment>
                  ))}
                </Box>
              )}
            </Box>
          </Box>

          {/* key: при переходе к другому блоку прокрутка панели начинается сверху. */}
          <Box key={itemKey} sx={{ flex: 1, overflowY: 'auto', px: 3, py: 2.5 }}>
            {item.type === 'node' ? (
              <NodeBody item={item} onNavigate={onNavigate} tableIds={tableIds} />
            ) : (
              <>
                <Box
                  sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mb: 2 }}
                >
                  <Box
                    component="span"
                    sx={{
                      fontFamily: fonts.mono,
                      fontSize: 13,
                      px: 1,
                      py: 0.5,
                      borderRadius: `${radius.sm}px`,
                      backgroundColor: c.accentSoft,
                      color: c.accent,
                    }}
                  >
                    {item.facts.protocol}
                  </Box>
                  {item.label && <Mono muted>{item.label}</Mono>}
                  {item.dashed && (
                    <Typography sx={{ fontSize: 13, color: c.textMuted }}>
                      · фоновая / по расписанию
                    </Typography>
                  )}
                </Box>
                <Box
                  component="ul"
                  sx={{ m: 0, pl: 2.5, '& li': { mb: 0.9, fontSize: 14, lineHeight: 1.55 } }}
                >
                  {item.facts.details.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </Box>
              </>
            )}
          </Box>
        </Box>
      )}
    </Drawer>
  );
};
