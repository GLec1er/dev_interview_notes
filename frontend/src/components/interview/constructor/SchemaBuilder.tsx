import { type KeyboardEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Box, IconButton, ListSubheader, Menu, MenuItem, Tooltip, Typography } from '@mui/material';
import {
  AddRounded as AddIcon,
  CheckCircleOutlineRounded as OkIcon,
  CloseRounded as RemoveIcon,
  DragIndicatorRounded as DragIcon,
  HighlightOffRounded as ExtraIcon,
  SwapHorizRounded as MoveIcon,
  TableChartOutlined as TableIcon,
  WarningAmberRounded as WarnIcon,
} from '@mui/icons-material';
import {
  type Announcements,
  DndContext,
  type DragEndEvent,
  DragOverlay,
  type DragStartEvent,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  rectIntersection,
  type CollisionDetection,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { fonts, radius, useTokens } from '../../../theme/tokens';
import type { ConstructorPiece } from '../../../types';
import { type FieldMark, type FieldPlace, type PlacedField, type RefMark, placeField, setFieldRef, unplaceField } from './schema';

const POOL_ZONE = 'zone:pool';
const tid = (name: string) => `t:${name}`;
const pid = (id: string) => `p:${id}`;
const fid = (id: string) => `f:${id}`;
const pieceOf = (dndId: string | number) => String(dndId).slice(2);

const PLACE_LABEL: Record<FieldPlace, string> = { ok: 'на месте', table: 'не в той таблице', extra: 'лишнее поле' };
const REF_LABEL: Record<RefMark, string> = { ok: 'ссылка верна', wrong: 'ссылка не та', missing: 'не отмечен внешний ключ' };

/** Сначала то, что под указателем, иначе — что пересекается: карточки таблиц разного размера. */
const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length ? hits : rectIntersection(args);
};

interface SchemaBuilderProps {
  tables: string[];
  pieces: ConstructorPiece[];
  placed: PlacedField[];
  onChange: (placed: PlacedField[]) => void;
  /** Пометки после сдачи: схема становится только для чтения. */
  marks?: FieldMark[];
  missing?: string[];
  disabled?: boolean;
}

/**
 * Сборка схемы БД: поля раскладываются по заданным таблицам (перетаскиванием или через меню),
 * у внешнего ключа выбирается таблица, на которую он ссылается. Delete на поле убирает его из схемы.
 */
export const SchemaBuilder = ({ tables, pieces, placed, onChange, marks, missing, disabled }: SchemaBuilderProps) => {
  const { c } = useTokens();
  const locked = Boolean(marks) || Boolean(disabled);
  const byId = useMemo(() => new Map(pieces.map((p) => [p.id, p])), [pieces]);
  const placedIds = new Set(placed.map((p) => p.id));
  const pool = pieces.filter((p) => !placedIds.has(p.id));
  const [status, setStatus] = useState('');
  const [dragging, setDragging] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ anchor: HTMLElement; id: string } | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);

  const textOf = (id: string) => byId.get(id)?.text ?? '';
  const quote = (id: string) => `«${textOf(id)}»`;

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 6 } }),
  );

  const commit = (next: PlacedField[], message: string, focus?: string) => {
    onChange(next);
    setStatus(message);
    if (focus) setFocusId(focus);
  };
  const put = (id: string, table: string) => {
    const next = placeField(placed, id, table);
    if (next !== placed) commit(next, `Поле ${quote(id)} — в таблице ${table}`, id);
  };
  const remove = (id: string) => commit(unplaceField(placed, id), `Поле ${quote(id)} убрано из схемы`);
  const link = (id: string, ref: string | undefined) =>
    commit(setFieldRef(placed, id, ref), ref ? `Поле ${quote(id)} ссылается на ${ref}` : `Поле ${quote(id)} — не внешний ключ`);

  const onDragStart = (e: DragStartEvent) => setDragging(String(e.active.id));
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    setDragging(null);
    if (!over) return;
    const id = pieceOf(active.id);
    const overId = String(over.id);
    if (overId.startsWith('t:')) put(id, overId.slice(2));
    else if (overId === POOL_ZONE && String(active.id).startsWith('f:')) remove(id);
  };

  const announcements: Announcements = {
    onDragStart: ({ active }) => `Взято поле ${quote(pieceOf(active.id))}`,
    onDragOver: ({ over }) => (over ? (String(over.id).startsWith('t:') ? `Над таблицей ${pieceOf(over.id)}` : 'Над списком полей') : 'Вне таблиц'),
    onDragEnd: ({ active, over }) => (over ? `Поле ${quote(pieceOf(active.id))} отпущено` : 'Перетаскивание отменено'),
    onDragCancel: () => 'Перетаскивание отменено',
  };

  const menuField = menu ? placed.find((p) => p.id === menu.id) : undefined;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collision}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={() => setDragging(null)}
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable: 'Нажмите на поле, чтобы выбрать таблицу. В таблице: список «ссылка» отмечает внешний ключ, Delete убирает поле из схемы.',
        },
      }}
    >
      {!locked && <Pool pieces={pool} dragging={dragging} onPick={(anchor, id) => setMenu({ anchor, id })} />}

      <Box
        component="section"
        aria-label="Схема"
        sx={{ mt: locked ? 0 : 2, display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))' }, gap: 1.5 }}
      >
        {tables.map((table) => {
          const rows = placed.map((p, i) => ({ p, mark: marks?.[i] })).filter(({ p }) => p.table === table);
          return (
            <TableCard key={table} name={table} count={rows.length} locked={locked} dragging={dragging}>
              {rows.map(({ p, mark }) => (
                <FieldRow
                  key={p.id}
                  field={p}
                  text={textOf(p.id)}
                  tables={tables}
                  mark={mark}
                  locked={locked}
                  autoFocus={focusId === p.id}
                  onFocused={() => setFocusId(null)}
                  onRef={(ref) => link(p.id, ref)}
                  onMove={(anchor) => setMenu({ anchor, id: p.id })}
                  onRemove={() => remove(p.id)}
                />
              ))}
            </TableCard>
          );
        })}
      </Box>

      {marks && missing && missing.length > 0 && (
        <Typography variant="body2" sx={{ mt: 1.5, color: c.warning }}>
          Не на своём месте полей эталона: {missing.length}. Какие — видно в эталоне.
        </Typography>
      )}

      <Menu
        open={Boolean(menu)}
        anchorEl={menu?.anchor}
        onClose={() => setMenu(null)}
        MenuListProps={{ 'aria-label': menu ? `Куда положить поле ${textOf(menu.id)}` : undefined, dense: true }}
      >
        <ListSubheader sx={{ lineHeight: 2.5, fontFamily: fonts.mono }}>{menu ? `${textOf(menu.id)} → в таблицу` : ''}</ListSubheader>
        {tables.map((table) => (
          <MenuItem
            key={table}
            disabled={menuField?.table === table}
            onClick={() => {
              if (menu) put(menu.id, table);
              setMenu(null);
            }}
            sx={{ fontFamily: fonts.mono, fontSize: '.8125rem' }}
          >
            {table}
          </MenuItem>
        ))}
        {menuField && (
          <MenuItem
            onClick={() => {
              remove(menuField.id);
              setMenu(null);
            }}
            sx={{ color: c.textMuted, fontSize: '.8125rem' }}
          >
            Убрать из схемы
          </MenuItem>
        )}
      </Menu>

      <Box role="status" aria-live="polite" sx={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>
        {status}
      </Box>

      <DragOverlay dropAnimation={null}>
        {dragging ? (
          <Box sx={{ px: 1.25, py: 0.75, borderRadius: `${radius.md}px`, border: `1px solid ${c.accent}`, bgcolor: c.surface, boxShadow: 6, fontFamily: fonts.mono, fontSize: '.8125rem', color: c.text, cursor: 'grabbing', width: 'max-content' }}>
            {textOf(pieceOf(dragging))}
          </Box>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
};

const Pool = ({ pieces, dragging, onPick }: { pieces: ConstructorPiece[]; dragging: string | null; onPick: (anchor: HTMLElement, id: string) => void }) => {
  const { c } = useTokens();
  const { setNodeRef, isOver } = useDroppable({ id: POOL_ZONE });
  return (
    <Box
      ref={setNodeRef}
      component="section"
      aria-label="Поля"
      sx={{ p: 1.5, borderRadius: `${radius.lg}px`, border: `1px dashed ${isOver && dragging?.startsWith('f:') ? c.accent : c.borderStrong}`, bgcolor: c.surface2 }}
    >
      <Typography variant="overline" component="h3" sx={{ display: 'block', color: c.textSubtle, lineHeight: 1.6, mb: 1 }}>
        Поля · {pieces.length}
      </Typography>
      <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
        {pieces.map((p) => (
          <PoolChip key={p.id} piece={p} onPick={(anchor) => onPick(anchor, p.id)} />
        ))}
      </Box>
      {pieces.length === 0 && (
        <Typography variant="caption" component="p" sx={{ color: c.textMuted, m: 0 }}>
          Все поля разложены. Лишнее можно перетащить обратно.
        </Typography>
      )}
    </Box>
  );
};

const PoolChip = ({ piece, onPick }: { piece: ConstructorPiece; onPick: (anchor: HTMLElement) => void }) => {
  const { c } = useTokens();
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({ id: pid(piece.id) });
  // с клавиатуры поле кладётся через меню таблиц (Enter/пробел), без перетаскивания
  const pointerListeners = Object.fromEntries(Object.entries(listeners ?? {}).filter(([name]) => name !== 'onKeyDown'));
  return (
    <Box component="li" ref={setNodeRef} sx={{ opacity: isDragging ? 0.4 : 1 }}>
      <Box
        component="button"
        type="button"
        {...attributes}
        {...pointerListeners}
        aria-roledescription="поле"
        aria-haspopup="menu"
        aria-label={`Поле ${piece.text}: выбрать таблицу`}
        onClick={(e) => onPick(e.currentTarget)}
        sx={{
          all: 'unset', boxSizing: 'border-box', display: 'inline-flex', alignItems: 'center', gap: 0.5,
          pl: 0.75, pr: 1.25, minHeight: 36, borderRadius: `${radius.md}px`, border: `1px solid ${c.border}`, bgcolor: c.surface,
          fontFamily: fonts.mono, fontSize: '.8125rem', color: c.text, cursor: 'grab', touchAction: 'manipulation',
          transition: 'border-color .15s, background-color .15s',
          '&:hover': { borderColor: c.accentBorder, bgcolor: c.surfaceHover },
          '&:focus-visible': { outline: `2px solid ${c.accent}`, outlineOffset: 2 },
        }}
      >
        <AddIcon sx={{ fontSize: 16, color: c.accent }} />
        {piece.text}
      </Box>
    </Box>
  );
};

const TableCard = ({ name, count, locked, dragging, children }: { name: string; count: number; locked: boolean; dragging: string | null; children: ReactNode }) => {
  const { c } = useTokens();
  const { setNodeRef, isOver } = useDroppable({ id: tid(name), disabled: locked });
  return (
    <Box
      ref={setNodeRef}
      role="group"
      aria-label={`Таблица ${name}`}
      sx={{
        borderRadius: `${radius.lg}px`, overflow: 'hidden', minWidth: 0,
        border: `1px ${count || locked ? 'solid' : 'dashed'} ${isOver && dragging ? c.accent : c.border}`, bgcolor: c.surface,
        transition: 'border-color .15s',
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, px: 1.5, py: 1, borderBottom: `1px solid ${c.border}`, bgcolor: c.surface2 }}>
        <TableIcon sx={{ fontSize: 16, color: c.accent }} />
        <Typography component="h3" sx={{ fontFamily: fonts.mono, fontSize: '.875rem', fontWeight: 650, color: c.text, minWidth: 0, overflowWrap: 'anywhere' }}>
          {name}
        </Typography>
        <Typography component="span" variant="caption" sx={{ ml: 'auto', color: c.textSubtle, fontVariantNumeric: 'tabular-nums' }}>
          {count}
        </Typography>
      </Box>
      <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 1, display: 'grid', gap: 0.5, minHeight: 52 }}>
        {children}
        {count === 0 && !locked && (
          <Typography component="li" variant="caption" sx={{ color: c.textMuted, textAlign: 'center', py: 1.25 }}>
            Перетащите сюда поля
          </Typography>
        )}
      </Box>
    </Box>
  );
};

interface FieldRowProps {
  field: PlacedField;
  text: string;
  tables: string[];
  mark?: FieldMark;
  locked: boolean;
  autoFocus: boolean;
  onFocused: () => void;
  onRef: (ref: string | undefined) => void;
  onMove: (anchor: HTMLElement) => void;
  onRemove: () => void;
}

const FieldRow = ({ field, text, tables, mark, locked, autoFocus, onFocused, onRef, onMove, onRemove }: FieldRowProps) => {
  const { c } = useTokens();
  const rowRef = useRef<HTMLDivElement>(null);
  // после переноса из меню фокус переходит на поле в новой таблице
  useEffect(() => {
    if (!autoFocus) return;
    const el = rowRef.current;
    if (el && !el.contains(document.activeElement)) el.focus();
    onFocused();
  }, [autoFocus, onFocused]);
  const { setNodeRef, setActivatorNodeRef, listeners, attributes, isDragging } = useDraggable({ id: fid(field.id), disabled: locked });

  const placeColor = mark ? { ok: c.success, table: c.warning, extra: c.danger }[mark.place] : null;
  const placeBg = mark ? { ok: c.successSoft, table: c.warningSoft, extra: c.dangerSoft }[mark.place] : null;
  const refColor = mark?.ref ? { ok: c.success, wrong: c.danger, missing: c.warning }[mark.ref] : c.textMuted;
  const issue = mark && mark.place === 'ok' && mark.ref && mark.ref !== 'ok' ? mark.ref : null;
  const color = issue ? (issue === 'wrong' ? c.danger : c.warning) : placeColor;
  const MarkIcon = mark ? (mark.place === 'ok' && !issue ? OkIcon : mark.place === 'extra' || issue === 'wrong' ? ExtraIcon : WarnIcon) : null;
  const notes = mark ? [mark.place !== 'ok' && PLACE_LABEL[mark.place], mark.ref && mark.ref !== 'ok' && REF_LABEL[mark.ref]].filter(Boolean) : [];
  const label = `${text}${field.ref ? `, ссылается на ${field.ref}` : ''}${mark ? `, ${[PLACE_LABEL[mark.place], mark.ref && REF_LABEL[mark.ref]].filter(Boolean).join(', ')}` : ''}`;

  const onKeyDown = (e: KeyboardEvent) => {
    if (locked || e.target !== e.currentTarget) return;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      onRemove();
    }
  };

  return (
    <Box component="li" ref={setNodeRef} sx={{ opacity: isDragging ? 0.4 : 1 }}>
      <Box
        ref={rowRef}
        tabIndex={locked ? -1 : 0}
        aria-label={label}
        onKeyDown={onKeyDown}
        sx={{
          // имя поля не рвётся посреди слова: если не помещается, ссылка и кнопки уходят на вторую строку
          display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 0.5, minHeight: 40, pl: 0.25, pr: 0.5, py: 0.25,
          borderRadius: `${radius.md}px`, border: `1px solid ${color ?? c.border}`, bgcolor: (issue ? (issue === 'wrong' ? c.dangerSoft : c.warningSoft) : placeBg) ?? c.surface2,
          '&:focus-visible': { outline: `2px solid ${c.accent}`, outlineOffset: 2 },
        }}
      >
        {locked ? (
          MarkIcon && <MarkIcon aria-hidden sx={{ fontSize: 18, color: color ?? c.textMuted, mx: 0.5, flexShrink: 0 }} />
        ) : (
          <IconButton
            ref={setActivatorNodeRef}
            size="small"
            {...attributes}
            {...listeners}
            tabIndex={-1}
            aria-hidden
            sx={{ cursor: 'grab', touchAction: 'none', color: c.textSubtle, flexShrink: 0, p: 0.5 }}
          >
            <DragIcon fontSize="small" />
          </IconButton>
        )}
        <Box sx={{ flex: '1 0 auto', maxWidth: '100%', py: 0.5 }}>
          <Typography component="span" sx={{ display: 'block', fontFamily: fonts.mono, fontSize: '.8125rem', lineHeight: 1.45, color: c.text, overflowWrap: 'anywhere' }}>
            {text}
            {locked && field.ref && (
              <Box component="span" sx={{ color: refColor, ml: 0.75 }}>
                → {field.ref}
              </Box>
            )}
          </Typography>
          {notes.length > 0 && (
            <Typography component="span" sx={{ display: 'block', fontSize: '.6875rem', color: color ?? c.textMuted }}>
              {notes.join(' · ')}
            </Typography>
          )}
        </Box>
        {!locked && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, ml: 'auto' }}>
            <Box
              component="select"
              value={field.ref ?? ''}
              onChange={(e) => onRef(e.target.value || undefined)}
              aria-label={`Внешний ключ поля ${text}`}
              sx={{
                flexShrink: 0, maxWidth: { xs: 112, sm: 128 }, height: 30, px: 0.75, borderRadius: `${radius.sm}px`,
                border: `1px solid ${field.ref ? c.accentBorder : c.border}`, bgcolor: field.ref ? c.accentSoft : c.surface,
                color: field.ref ? c.accent : c.textMuted, fontFamily: fonts.mono, fontSize: '.75rem', cursor: 'pointer',
                '&:focus-visible': { outline: `2px solid ${c.accent}`, outlineOffset: 1 },
              }}
            >
              <option value="">ссылка…</option>
              {tables.map((t) => (
                <option key={t} value={t}>
                  → {t}
                </option>
              ))}
            </Box>
            <FieldAction title="Перенести в другую таблицу" onClick={(e) => onMove(e.currentTarget)} icon={<MoveIcon fontSize="small" />} />
            <FieldAction title="Убрать из схемы (Delete)" onClick={onRemove} icon={<RemoveIcon fontSize="small" />} />
          </Box>
        )}
      </Box>
    </Box>
  );
};

const FieldAction = ({ title, onClick, icon }: { title: string; onClick: (e: React.MouseEvent<HTMLElement>) => void; icon: ReactNode }) => (
  <Tooltip title={title} disableInteractive>
    <IconButton size="small" aria-label={title} onClick={onClick} sx={{ p: 0.5, flexShrink: 0 }}>
      {icon}
    </IconButton>
  </Tooltip>
);
