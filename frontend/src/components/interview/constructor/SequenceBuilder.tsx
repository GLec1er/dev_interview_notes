import { type KeyboardEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Box, IconButton, Stack, Tooltip, Typography } from '@mui/material';
import {
  AddRounded as AddIcon,
  ArrowDownwardRounded as DownIcon,
  ArrowUpwardRounded as UpIcon,
  CheckCircleOutlineRounded as OkIcon,
  CloseRounded as RemoveIcon,
  DragIndicatorRounded as DragIcon,
  FormatIndentDecreaseRounded as OutdentIcon,
  FormatIndentIncreaseRounded as IndentIcon,
  HighlightOffRounded as ExtraIcon,
  SwapVertRounded as OrderIcon,
  WarningAmberRounded as IndentWarnIcon,
} from '@mui/icons-material';
import {
  type Announcements,
  DndContext,
  type DragEndEvent,
  DragOverlay,
  type DragStartEvent,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { fonts, radius, useTokens } from '../../../theme/tokens';
import type { ConstructorPiece } from '../../../types';
import { MAX_INDENT, type PlacedStep, type StepMark, insertStep, moveStep, shiftIndent } from './sequence';

/** Сдвиг на один уровень вложенности: в пикселях при отрисовке и при перетаскивании вбок. */
const INDENT_PX = 24;
const SOLUTION_ZONE = 'zone:solution';
const POOL_ZONE = 'zone:pool';
const sid = (id: string) => `s:${id}`;
const pid = (id: string) => `p:${id}`;
const pieceOf = (dndId: string | number) => String(dndId).slice(2);

const MARK_LABEL: Record<StepMark, string> = {
  ok: 'на месте',
  indent: 'не та вложенность',
  order: 'не на своём месте',
  extra: 'лишний шаг',
};

interface SequenceBuilderProps {
  pieces: ConstructorPiece[];
  order: PlacedStep[];
  onChange: (order: PlacedStep[]) => void;
  /** Пометки после сдачи: сборка становится только для чтения. */
  marks?: StepMark[];
  missing?: string[];
  disabled?: boolean;
}

/**
 * Сборка алгоритма из блоков: перетаскивание мышью и пальцем, тап по блоку, кнопки и клавиатура.
 * Строка решения: Alt+↑/↓ — переставить, Alt+←/→ — вложенность, Delete — убрать обратно в блоки.
 */
export const SequenceBuilder = ({ pieces, order, onChange, marks, missing, disabled }: SequenceBuilderProps) => {
  const { c } = useTokens();
  const locked = Boolean(marks) || Boolean(disabled);
  const byId = useMemo(() => new Map(pieces.map((p) => [p.id, p])), [pieces]);
  const placed = new Set(order.map((s) => s.id));
  const pool = pieces.filter((p) => !placed.has(p.id));
  const [status, setStatus] = useState('');
  const [dragging, setDragging] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);

  const textOf = (id: string) => byId.get(id)?.text ?? '';
  const quote = (id: string) => `«${textOf(id)}»`;

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const commit = (next: PlacedStep[], message: string, focus?: string) => {
    onChange(next);
    setStatus(message);
    if (focus) setFocusId(focus);
  };

  const add = (id: string, at?: number) => {
    const next = insertStep(order, id, at);
    const pos = next.findIndex((s) => s.id === id);
    commit(next, `Шаг ${quote(id)} добавлен на позицию ${pos + 1}`);
  };
  const remove = (index: number) => {
    const id = order[index].id;
    const next = order.filter((_, i) => i !== index);
    commit(next, `Шаг ${quote(id)} убран в блоки`, next[Math.min(index, next.length - 1)]?.id);
  };
  const move = (index: number, to: number) => {
    if (to < 0 || to >= order.length) return;
    const id = order[index].id;
    commit(moveStep(order, index, to), `Шаг ${quote(id)} перемещён на позицию ${to + 1}`, id);
  };
  const indent = (index: number, delta: number) => {
    const next = shiftIndent(order, index, delta);
    if (next === order) return;
    commit(next, `Вложенность шага ${quote(order[index].id)}: ${next[index].indent}`, order[index].id);
  };

  const onRowKey = (e: KeyboardEvent, index: number) => {
    if (locked) return;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      remove(index);
      return;
    }
    if (!e.altKey) return;
    const actions: Record<string, () => void> = {
      ArrowUp: () => move(index, index - 1),
      ArrowDown: () => move(index, index + 1),
      ArrowLeft: () => indent(index, -1),
      ArrowRight: () => indent(index, 1),
    };
    if (actions[e.key]) {
      e.preventDefault();
      actions[e.key]();
    }
  };

  const onDragStart = (e: DragStartEvent) => setDragging(String(e.active.id));
  const onDragEnd = ({ active, over, delta }: DragEndEvent) => {
    setDragging(null);
    if (!over) return;
    const id = pieceOf(active.id);
    const fromPool = String(active.id).startsWith('p:');
    const overId = String(over.id);
    const overIndex = overId.startsWith('s:') ? order.findIndex((s) => s.id === pieceOf(overId)) : -1;

    if (fromPool) {
      if (overId === SOLUTION_ZONE) add(id);
      else if (overIndex >= 0) add(id, overIndex);
      return;
    }
    const from = order.findIndex((s) => s.id === id);
    if (overId === POOL_ZONE || overId.startsWith('p:')) {
      remove(from);
      return;
    }
    const to = overIndex >= 0 ? overIndex : from;
    let next = moveStep(order, from, to);
    // перетаскивание вбок меняет вложенность
    const shift = Math.round(delta.x / INDENT_PX);
    if (shift) next = shiftIndent(next, to, shift);
    if (next !== order) commit(next, `Шаг ${quote(id)} на позиции ${to + 1}, вложенность ${next[to].indent}`, id);
  };

  const announcements: Announcements = {
    onDragStart: ({ active }) => `Взят шаг ${quote(pieceOf(active.id))}`,
    onDragOver: ({ over }) => (over ? (String(over.id).startsWith('s:') ? `Над шагом ${quote(pieceOf(over.id))}` : over.id === POOL_ZONE ? 'Над блоками' : 'Над решением') : 'Вне списков'),
    onDragEnd: ({ active, over }) => (over ? `Шаг ${quote(pieceOf(active.id))} отпущен` : 'Перетаскивание отменено'),
    onDragCancel: () => 'Перетаскивание отменено',
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={() => setDragging(null)}
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable:
            'Пробел или Enter — взять шаг, стрелки — перенести, пробел — отпустить, Escape — отменить. ' +
            'На строке решения: Alt со стрелками вверх и вниз переставляет, Alt со стрелками влево и вправо меняет вложенность, Delete убирает шаг.',
        },
      }}
    >
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: locked ? 'minmax(0, 1fr)' : 'minmax(0, 2fr) minmax(0, 3fr)' },
          gap: 2,
          alignItems: 'start',
        }}
      >
        {!locked && <Pool pieces={pool} onAdd={(id) => add(id)} dragging={dragging} />}

        <SolutionZone empty={order.length === 0} locked={locked}>
          <SortableContext items={order.map((s) => sid(s.id))} strategy={verticalListSortingStrategy}>
            <Box component="ol" aria-label="Ваше решение" sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', gap: 0.75 }}>
              {order.map((step, i) => (
                <SolutionRow
                  key={step.id}
                  step={step}
                  index={i}
                  total={order.length}
                  text={textOf(step.id)}
                  mark={marks?.[i]}
                  locked={locked}
                  autoFocus={focusId === step.id}
                  onFocused={() => setFocusId(null)}
                  onKeyDown={(e) => onRowKey(e, i)}
                  onMove={(to) => move(i, to)}
                  onIndent={(d) => indent(i, d)}
                  onRemove={() => remove(i)}
                />
              ))}
            </Box>
          </SortableContext>
          {order.length === 0 && (
            <Typography variant="body2" sx={{ color: c.textMuted, textAlign: 'center', py: 3 }}>
              Перетащите сюда блоки или нажмите на них — они встанут по порядку.
            </Typography>
          )}
        </SolutionZone>
      </Box>

      {marks && missing && missing.length > 0 && (
        <Typography variant="body2" sx={{ mt: 1.5, color: c.warning }}>
          Пропущено шагов: {missing.length}. Какие — видно в эталоне.
        </Typography>
      )}

      <Box role="status" aria-live="polite" sx={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>
        {status}
      </Box>

      <DragOverlay dropAnimation={null}>
        {dragging ? (
          <Box sx={{ px: 1.5, py: 1, borderRadius: `${radius.md}px`, border: `1px solid ${c.accent}`, bgcolor: c.surface, boxShadow: 6, fontFamily: fonts.mono, fontSize: '.8125rem', color: c.text, cursor: 'grabbing' }}>
            {textOf(pieceOf(dragging))}
          </Box>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
};

const Pool = ({ pieces, onAdd, dragging }: { pieces: ConstructorPiece[]; onAdd: (id: string) => void; dragging: string | null }) => {
  const { c } = useTokens();
  const { setNodeRef, isOver } = useDroppable({ id: POOL_ZONE });
  return (
    <Box
      ref={setNodeRef}
      component="section"
      aria-label="Блоки"
      sx={{
        p: 1.5, borderRadius: `${radius.lg}px`, border: `1px dashed ${isOver && dragging?.startsWith('s:') ? c.accent : c.borderStrong}`,
        bgcolor: c.surface2, minHeight: 64,
      }}
    >
      <Typography variant="overline" component="h3" sx={{ display: 'block', color: c.textSubtle, lineHeight: 1.6, mb: 1 }}>
        Блоки · {pieces.length}
      </Typography>
      <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', gap: 0.75 }}>
        {pieces.map((p) => (
          <PoolItem key={p.id} piece={p} onAdd={() => onAdd(p.id)} />
        ))}
      </Box>
      {pieces.length === 0 && (
        <Typography variant="caption" component="p" sx={{ color: c.textMuted, m: 0 }}>
          Все блоки в решении. Лишний можно перетащить обратно.
        </Typography>
      )}
    </Box>
  );
};

const PoolItem = ({ piece, onAdd }: { piece: ConstructorPiece; onAdd: () => void }) => {
  const { c } = useTokens();
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({ id: pid(piece.id) });
  // С клавиатуры блок добавляется кнопкой (Enter/пробел), без перетаскивания: порядок правится в решении
  const pointerListeners = Object.fromEntries(Object.entries(listeners ?? {}).filter(([name]) => name !== 'onKeyDown'));
  return (
    <Box component="li" ref={setNodeRef} sx={{ opacity: isDragging ? 0.4 : 1 }}>
      <Box
        component="button"
        type="button"
        {...attributes}
        {...pointerListeners}
        aria-roledescription="блок"
        aria-label={`Добавить в решение: ${piece.text}`}
        // тап или клик добавляет блок в конец решения
        onClick={onAdd}
        sx={{
          all: 'unset', boxSizing: 'border-box', width: '100%', display: 'flex', alignItems: 'flex-start', gap: 1,
          px: 1.25, py: 1, minHeight: 40, borderRadius: `${radius.md}px`, border: `1px solid ${c.border}`, bgcolor: c.surface,
          fontFamily: fonts.mono, fontSize: '.8125rem', lineHeight: 1.45, color: c.text, cursor: 'grab', touchAction: 'manipulation',
          overflowWrap: 'anywhere', transition: 'border-color .15s, background-color .15s',
          '&:hover': { borderColor: c.accentBorder, bgcolor: c.surfaceHover },
          '&:focus-visible': { outline: `2px solid ${c.accent}`, outlineOffset: 2 },
        }}
      >
        <AddIcon sx={{ fontSize: 16, mt: '1px', color: c.accent, flexShrink: 0 }} />
        {piece.text}
      </Box>
    </Box>
  );
};

const SolutionZone = ({ children, empty, locked }: { children: ReactNode; empty: boolean; locked: boolean }) => {
  const { c } = useTokens();
  const { setNodeRef, isOver } = useDroppable({ id: SOLUTION_ZONE, disabled: locked });
  return (
    <Box
      ref={setNodeRef}
      component="section"
      aria-label="Сборка решения"
      sx={{
        p: 1.5, borderRadius: `${radius.lg}px`, minHeight: 120,
        border: `1px ${empty ? 'dashed' : 'solid'} ${isOver ? c.accent : c.border}`, bgcolor: c.surface,
      }}
    >
      <Typography variant="overline" component="h3" sx={{ display: 'block', color: c.textSubtle, lineHeight: 1.6, mb: 1 }}>
        Ваше решение
      </Typography>
      {children}
    </Box>
  );
};

interface SolutionRowProps {
  step: PlacedStep;
  index: number;
  total: number;
  text: string;
  mark?: StepMark;
  locked: boolean;
  autoFocus: boolean;
  onFocused: () => void;
  onKeyDown: (e: KeyboardEvent) => void;
  onMove: (to: number) => void;
  onIndent: (delta: number) => void;
  onRemove: () => void;
}

const SolutionRow = ({ step, index, total, text, mark, locked, autoFocus, onFocused, onKeyDown, onMove, onIndent, onRemove }: SolutionRowProps) => {
  const { c } = useTokens();
  const rowRef = useRef<HTMLDivElement>(null);
  // после перестановки с клавиатуры фокус остаётся на переставленной строке
  useEffect(() => {
    if (!autoFocus) return;
    const el = rowRef.current;
    if (el && !el.contains(document.activeElement)) el.focus();
    onFocused();
  }, [autoFocus, onFocused]);
  const { setNodeRef, setActivatorNodeRef, listeners, attributes, transform, transition, isDragging } = useSortable({
    id: sid(step.id),
    disabled: locked,
  });
  const markColor = mark ? { ok: c.success, indent: c.warning, order: c.warning, extra: c.danger }[mark] : null;
  const markBg = mark ? { ok: c.successSoft, indent: c.warningSoft, order: c.warningSoft, extra: c.dangerSoft }[mark] : null;
  const MarkIcon = mark ? { ok: OkIcon, indent: IndentWarnIcon, order: OrderIcon, extra: ExtraIcon }[mark] : null;
  const label = `${index + 1}. ${text}${step.indent ? `, вложенность ${step.indent}` : ''}${mark ? `, ${MARK_LABEL[mark]}` : ''}`;

  return (
    <Box
      component="li"
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      sx={{ pl: `${step.indent * INDENT_PX}px`, opacity: isDragging ? 0.4 : 1, transition: 'padding-left .15s' }}
    >
      <Box
        tabIndex={locked ? -1 : 0}
        ref={rowRef}
        aria-label={label}
        onKeyDown={onKeyDown}
        sx={{
          // на телефоне кнопки уходят под текст, иначе текст сжимается в узкую колонку
          display: 'flex', flexWrap: { xs: 'wrap', sm: 'nowrap' }, alignItems: 'center', gap: 0.5, minHeight: 40, pl: 0.5, pr: 0.5, py: 0.25,
          borderRadius: `${radius.md}px`, border: `1px solid ${markColor ?? c.border}`, bgcolor: markBg ?? c.surface2,
          borderLeft: `3px solid ${markColor ?? (step.indent ? c.accentBorder : c.border)}`,
          '&:focus-visible': { outline: `2px solid ${c.accent}`, outlineOffset: 2 },
          '&:hover .row-actions, &:focus-within .row-actions': { opacity: 1 },
        }}
      >
        {locked ? (
          MarkIcon && <MarkIcon aria-hidden sx={{ fontSize: 18, color: markColor ?? c.textMuted, mx: 0.5, flexShrink: 0 }} />
        ) : (
          <IconButton
            ref={setActivatorNodeRef}
            size="small"
            {...attributes}
            {...listeners}
            aria-label={`Перетащить шаг ${index + 1}`}
            aria-roledescription="перетаскиваемый шаг"
            sx={{ cursor: 'grab', touchAction: 'none', color: c.textSubtle, flexShrink: 0 }}
          >
            <DragIcon fontSize="small" />
          </IconButton>
        )}
        <Typography component="span" sx={{ fontFamily: fonts.mono, fontSize: '.75rem', color: c.textSubtle, minWidth: 18, flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>
          {index + 1}
        </Typography>
        <Box sx={{ flex: 1, minWidth: 0, py: 0.5 }}>
          <Typography component="span" sx={{ display: 'block', fontFamily: fonts.mono, fontSize: '.8125rem', lineHeight: 1.45, color: c.text, overflowWrap: 'anywhere' }}>
            {text}
          </Typography>
          {mark && mark !== 'ok' && (
            <Typography component="span" sx={{ display: 'block', fontSize: '.6875rem', color: markColor ?? c.textMuted }}>
              {MARK_LABEL[mark]}
            </Typography>
          )}
        </Box>
        {!locked && (
          <Stack
            className="row-actions"
            direction="row"
            sx={{
              flexShrink: 0, flexBasis: { xs: '100%', sm: 'auto' }, justifyContent: 'flex-end', mt: { xs: -0.5, sm: 0 },
              opacity: { xs: 1, md: 0.55 }, transition: 'opacity .15s', '& .MuiIconButton-root': { p: { xs: 0.5, sm: 0.625 } },
            }}
          >
            <RowAction title="Выше (Alt+↑)" disabled={index === 0} onClick={() => onMove(index - 1)} icon={<UpIcon fontSize="small" />} />
            <RowAction title="Ниже (Alt+↓)" disabled={index === total - 1} onClick={() => onMove(index + 1)} icon={<DownIcon fontSize="small" />} />
            <RowAction title="Меньше отступ (Alt+←)" disabled={step.indent === 0} onClick={() => onIndent(-1)} icon={<OutdentIcon fontSize="small" />} />
            <RowAction title="Больше отступ (Alt+→)" disabled={index === 0 || step.indent >= MAX_INDENT} onClick={() => onIndent(1)} icon={<IndentIcon fontSize="small" />} />
            <RowAction title="Убрать в блоки (Delete)" onClick={onRemove} icon={<RemoveIcon fontSize="small" />} />
          </Stack>
        )}
      </Box>
    </Box>
  );
};

const RowAction = ({ title, onClick, icon, disabled }: { title: string; onClick: () => void; icon: ReactNode; disabled?: boolean }) => (
  <Tooltip title={title} disableInteractive>
    <span>
      <IconButton size="small" aria-label={title} onClick={onClick} disabled={disabled}>
        {icon}
      </IconButton>
    </span>
  </Tooltip>
);
