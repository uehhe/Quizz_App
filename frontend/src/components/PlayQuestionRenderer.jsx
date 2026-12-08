import { useEffect, useRef, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  GripVertical,
  RotateCcw,
  Unlink,
  X,
} from 'lucide-react';
import {
  evaluateDragDropSlots,
  getOptionLabel,
  getStatementLetter,
  parseColumnDragDropBlocks,
  parseDragDropTemplate,
  parseTrueFalseInput,
} from '../utils/shuffle';

const PAIR_COLORS = [
  { badge: 'bg-indigo-600 text-white', border: 'border-indigo-400 bg-indigo-50/70' },
  { badge: 'bg-emerald-600 text-white', border: 'border-emerald-400 bg-emerald-50/70' },
  { badge: 'bg-amber-600 text-white', border: 'border-amber-400 bg-amber-50/70' },
  { badge: 'bg-violet-600 text-white', border: 'border-violet-400 bg-violet-50/70' },
  { badge: 'bg-rose-600 text-white', border: 'border-rose-400 bg-rose-50/70' },
  { badge: 'bg-cyan-600 text-white', border: 'border-cyan-400 bg-cyan-50/70' },
  { badge: 'bg-orange-600 text-white', border: 'border-orange-400 bg-orange-50/70' },
  { badge: 'bg-teal-600 text-white', border: 'border-teal-400 bg-teal-50/70' },
];

// ---------------------------------------------------------------------------
// 1. Reorder Sortable Row
// ---------------------------------------------------------------------------
function SortableOrderRow({
  item,
  index,
  total,
  disabled,
  isRevealed,
  expectedText,
  onMove,
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.id, disabled });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const isExactPos = isRevealed && item.text === expectedText;

  let cardStyle = 'border-slate-200 bg-white hover:border-indigo-300';
  if (isDragging) {
    cardStyle = 'border-indigo-500 bg-indigo-50 shadow-lg ring-2 ring-indigo-200 z-20';
  } else if (isRevealed) {
    cardStyle = isExactPos
      ? 'border-emerald-500 bg-emerald-50/80'
      : 'border-rose-400 bg-rose-50/80';
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`flex items-center justify-between gap-4 rounded-2xl border-2 p-5 transition ${cardStyle}`}
    >
      <div className="flex items-center gap-4">
        <button
          type="button"
          disabled={disabled}
          {...attributes}
          {...listeners}
          className="cursor-grab touch-none rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 active:cursor-grabbing disabled:cursor-default disabled:opacity-40"
          aria-label="Kéo để sắp xếp"
        >
          <GripVertical className="h-5 w-5" />
        </button>

        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-bold ${
            isRevealed
              ? isExactPos
                ? 'bg-emerald-600 text-white'
                : 'bg-rose-600 text-white'
              : 'bg-slate-900 text-white'
          }`}
        >
          {index + 1}
        </span>

        <div>
          <span className="text-lg font-medium text-slate-900">
            {item.text}
          </span>
          {isRevealed && !isExactPos && (
            <span className="mt-1 block text-sm font-medium text-emerald-700">
              Vị trí {index + 1} đúng phải là: <strong>{expectedText}</strong>
            </span>
          )}
        </div>
      </div>

      {!disabled && (
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            disabled={index === 0}
            onClick={() => onMove(index, -1)}
            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 transition hover:bg-slate-50 disabled:opacity-30"
            title="Đưa lên"
          >
            <ArrowUp className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={index === total - 1}
            onClick={() => onMove(index, 1)}
            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 transition hover:bg-slate-50 disabled:opacity-30"
            title="Đưa xuống"
          >
            <ArrowDown className="h-4 w-4" />
          </button>
        </div>
      )}

      {isRevealed && (
        <span
          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
            isExactPos
              ? 'bg-emerald-100 text-emerald-800'
              : 'bg-rose-100 text-rose-800'
          }`}
        >
          {isExactPos ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}
          {isExactPos ? 'Đúng vị trí' : 'Sai vị trí'}
        </span>
      )}
    </div>
  );
}

function ReorderQuestionView({ question, value, onChange, disabled, isRevealed }) {
  const items = Array.isArray(value) ? value : [];
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleDragEnd = (event) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = items.findIndex((item) => item.id === active.id);
    const newIndex = items.findIndex((item) => item.id === over.id);
    if (oldIndex !== -1 && newIndex !== -1) {
      onChange(arrayMove(items, oldIndex, newIndex));
    }
  };

  const handleMove = (index, delta) => {
    const target = index + delta;
    if (target < 0 || target >= items.length) return;
    onChange(arrayMove(items, index, target));
  };

  return (
    <div className="mt-7 space-y-3.5">
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
      >
        <SortableContext
          items={items.map((item) => item.id)}
          strategy={verticalListSortingStrategy}
        >
          {items.map((item, idx) => (
            <SortableOrderRow
              key={item.id}
              item={item}
              index={idx}
              total={items.length}
              disabled={disabled}
              isRevealed={isRevealed}
              expectedText={question.correctItems?.[idx] || ''}
              onMove={handleMove}
            />
          ))}
        </SortableContext>
      </DndContext>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. Drag & Drop into Blanks
// ---------------------------------------------------------------------------
function DraggableWordChip({ token, sourceSlot, disabled, onClick }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: token.id,
    disabled,
    data: { token, sourceSlot },
  });

  const style = transform
    ? { transform: CSS.Translate.toString(transform) }
    : undefined;

  return (
    <button
      ref={setNodeRef}
      type="button"
      style={style}
      disabled={disabled}
      onClick={onClick}
      {...attributes}
      {...listeners}
      className={`inline-flex items-center gap-2 rounded-xl border-2 border-indigo-200 bg-white px-5 py-3 text-base font-medium text-indigo-950 shadow-xs transition select-none hover:-translate-y-0.5 hover:border-indigo-400 hover:bg-indigo-50 hover:shadow-md active:cursor-grabbing disabled:cursor-default disabled:hover:translate-y-0 ${
        isDragging ? 'opacity-35' : 'cursor-grab'
      }`}
    >
      <GripVertical className="h-4 w-4 text-indigo-400" />
      <span>{token.text}</span>
    </button>
  );
}

function DroppableBlankSlot({
  blankIndex,
  placedToken,
  disabled,
  isRevealed,
  expectedWord,
  isCorrectOverride = null,
  fullWidth = false,
  placeholderLabel = null,
  onClearSlot,
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `blank-${blankIndex}`,
    disabled,
  });

  const {
    attributes,
    listeners,
    setNodeRef: setDragRef,
    isDragging,
  } = useDraggable({
    id: placedToken ? placedToken.id : `empty-slot-${blankIndex}`,
    disabled: disabled || !placedToken,
    data: placedToken ? { token: placedToken, sourceSlot: blankIndex } : undefined,
  });

  const isCorrectBlank =
    isRevealed &&
    (isCorrectOverride !== null
      ? Boolean(isCorrectOverride)
      : Boolean(
          placedToken &&
            placedToken.text.trim().toLowerCase() ===
              (expectedWord || '').trim().toLowerCase()
        ));

  let slotStyle = 'border-dashed border-indigo-300 bg-indigo-50/50 text-indigo-500';
  if (isRevealed) {
    slotStyle = isCorrectBlank
      ? 'border-solid border-emerald-500 bg-emerald-100 text-emerald-900'
      : 'border-solid border-rose-500 bg-rose-100 text-rose-900';
  } else if (isOver) {
    slotStyle = 'border-solid border-indigo-600 bg-indigo-100 ring-2 ring-indigo-300 text-indigo-900';
  } else if (placedToken) {
    slotStyle = 'border-solid border-indigo-500 bg-indigo-600 text-white shadow-xs';
  }

  return (
    <span
      className={
        fullWidth
          ? 'flex w-full flex-col gap-1.5'
          : 'mx-2 my-1 inline-flex items-center align-middle'
      }
    >
      <span
        ref={setNodeRef}
        className={`inline-flex min-h-12 items-center justify-center rounded-xl border-2 px-4 py-2.5 text-base font-semibold transition hover:border-indigo-400 ${
          fullWidth ? 'w-full text-left justify-between' : 'min-w-36 px-5'
        } ${slotStyle}`}
      >
        {placedToken ? (
          <span
            ref={setDragRef}
            {...(!disabled ? attributes : {})}
            {...(!disabled ? listeners : {})}
            onClick={() => !disabled && onClearSlot(blankIndex)}
            title={!disabled ? 'Kéo đi nơi khác hoặc click để trả về kho từ' : undefined}
            className={`inline-flex w-full items-center justify-between gap-2 ${
              disabled ? '' : 'cursor-pointer'
            } ${isDragging ? 'opacity-40' : ''}`}
          >
            <span className="leading-snug">{placedToken.text}</span>
            {!disabled && <X className="h-4 w-4 shrink-0 opacity-80 hover:opacity-100" />}
          </span>
        ) : (
          <span className="text-sm font-medium opacity-80 sm:text-base">
            {placeholderLabel || `Ô trống #${blankIndex + 1}`}
          </span>
        )}
      </span>

      {isRevealed && !isCorrectBlank && (
        <span
          className={`inline-flex items-center rounded-xl bg-emerald-600 px-3 py-1.5 text-sm font-bold text-white shadow-xs ${
            fullWidth ? 'self-start' : 'ml-2'
          }`}
        >
          Đúng: {expectedWord}
        </span>
      )}
    </span>
  );
}

function DragDropQuestionView({ question, value, onChange, disabled, isRevealed }) {
  const placed = Array.isArray(value)
    ? value
    : Array(question.blanks?.length || 0).fill(null);
  const [activeToken, setActiveToken] = useState(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } })
  );

  const { setNodeRef: setBankDropRef, isOver: isOverBank } = useDroppable({
    id: 'word-bank',
    disabled,
  });

  const placedIds = new Set(placed.filter(Boolean).map((tok) => tok.id));
  const availableTokens = (question.wordBank || []).filter(
    (tok) => !placedIds.has(tok.id)
  );
  const segments = parseDragDropTemplate(question.template || '');
  const columnBlocks = parseColumnDragDropBlocks(question.template || '', question.groups);
  const slotEval = isRevealed
    ? evaluateDragDropSlots(
        question.blanks || [],
        placed.map((tok) => tok?.text || ''),
        question.groups
      )
    : null;

  const handleDragStart = (event) => {
    setActiveToken(event.active.data?.current?.token || null);
  };

  const handleDragEnd = (event) => {
    setActiveToken(null);
    const { active, over } = event;
    const dragData = active.data?.current;
    if (!dragData?.token) return;

    const { token, sourceSlot } = dragData;
    const next = [...placed];

    if (!over || over.id === 'word-bank') {
      if (sourceSlot !== null && sourceSlot !== undefined) {
        next[sourceSlot] = null;
        onChange(next);
      }
      return;
    }

    if (typeof over.id === 'string' && over.id.startsWith('blank-')) {
      const targetIdx = Number(over.id.replace('blank-', ''));
      if (Number.isNaN(targetIdx) || targetIdx < 0 || targetIdx >= next.length) return;

      const existingAtTarget = next[targetIdx];
      next[targetIdx] = token;
      if (sourceSlot !== null && sourceSlot !== undefined && sourceSlot !== targetIdx) {
        next[sourceSlot] = existingAtTarget || null;
      }
      onChange(next);
    }
  };

  const handleClickBankToken = (token) => {
    if (disabled) return;
    const firstEmpty = placed.findIndex((slot) => !slot);
    if (firstEmpty === -1) return;
    const next = [...placed];
    next[firstEmpty] = token;
    onChange(next);
  };

  const handleClearSlot = (slotIdx) => {
    if (disabled) return;
    const next = [...placed];
    next[slotIdx] = null;
    onChange(next);
  };

  const handleResetAll = () => {
    if (disabled) return;
    onChange(Array(question.blanks?.length || 0).fill(null));
  };

  return (
    <DndContext
      sensors={sensors}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      <div className="mt-7 space-y-6">
        {/* Column Board Mode (Kéo thả vào cột) vs Classic Sentence Template */}
        {columnBlocks ? (
          <div
            className={`grid grid-cols-1 gap-4 ${
              columnBlocks.length >= 3 ? 'md:grid-cols-3' : 'md:grid-cols-2'
            }`}
          >
            {columnBlocks.map((col, colIdx) => (
              <div
                key={colIdx}
                className="flex flex-col rounded-2xl border-2 border-slate-200/90 bg-slate-50/90 p-5"
              >
                <div className="mb-3.5 border-b border-slate-200 pb-2.5">
                  <span className="text-base font-extrabold text-slate-900 sm:text-lg">
                    {col.title}
                  </span>
                </div>
                <div className="flex flex-col gap-3">
                  {col.indices.map((blankIdx, localPos) => (
                    <DroppableBlankSlot
                      key={blankIdx}
                      blankIndex={blankIdx}
                      placedToken={placed[blankIdx] || null}
                      disabled={disabled}
                      isRevealed={isRevealed}
                      expectedWord={
                        slotEval?.slotResults[blankIdx]?.expectedHint ||
                        question.blanks?.[blankIdx] ||
                        ''
                      }
                      isCorrectOverride={
                        slotEval ? slotEval.slotResults[blankIdx]?.isCorrect : null
                      }
                      fullWidth
                      placeholderLabel={`Kéo thả thẻ #${localPos + 1} vào đây`}
                      onClearSlot={handleClearSlot}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-200/90 bg-slate-50/90 p-7 text-xl leading-loose font-medium whitespace-pre-line text-slate-900 md:p-8">
            {segments.map((seg, idx) =>
              seg.kind === 'text' ? (
                <span key={idx}>{seg.value}</span>
              ) : (
                <DroppableBlankSlot
                  key={idx}
                  blankIndex={seg.index}
                  placedToken={placed[seg.index] || null}
                  disabled={disabled}
                  isRevealed={isRevealed}
                  expectedWord={
                    slotEval?.slotResults[seg.index]?.expectedHint ||
                    question.blanks?.[seg.index] ||
                    ''
                  }
                  isCorrectOverride={
                    slotEval ? slotEval.slotResults[seg.index]?.isCorrect : null
                  }
                  onClearSlot={handleClearSlot}
                />
              )
            )}
          </div>
        )}

        {/* Word Bank */}
        <div
          ref={setBankDropRef}
          className={`rounded-2xl border-2 p-6 transition ${
            isOverBank
              ? 'border-indigo-400 bg-indigo-50/70'
              : 'border-dashed border-slate-300 bg-white'
          }`}
        >
          <div className="mb-4 flex items-center justify-between gap-2">
            <span className="text-xs font-bold tracking-wide text-slate-500 uppercase sm:text-sm">
              Kho từ vựng (Kéo thả vào ô trống hoặc click để điền nhanh)
            </span>
            {!disabled && placed.some(Boolean) && (
              <button
                type="button"
                onClick={handleResetAll}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3.5 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-200"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Đặt lại
              </button>
            )}
          </div>

          {availableTokens.length === 0 ? (
            <p className="py-3 text-center text-sm text-slate-400">
              Tất cả từ đã được sử dụng. Nhấn vào từ trong ô trống để trả lại kho.
            </p>
          ) : (
            <div className="flex flex-wrap gap-3.5">
              {availableTokens.map((token) => (
                <DraggableWordChip
                  key={token.id}
                  token={token}
                  sourceSlot={null}
                  disabled={disabled}
                  onClick={() => handleClickBankToken(token)}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      <DragOverlay>
        {activeToken ? (
          <div className="inline-flex items-center gap-2 rounded-xl border-2 border-indigo-500 bg-indigo-600 px-5 py-3 text-base font-bold text-white shadow-xl">
            <GripVertical className="h-4 w-4 opacity-80" />
            <span>{activeToken.text}</span>
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

// ---------------------------------------------------------------------------
// 3. Match Pairs (Click Left-Right)
// ---------------------------------------------------------------------------
function MatchQuestionView({ question, value, onChange, disabled, isRevealed }) {
  const map = value && typeof value === 'object' ? value : {};
  const [selected, setSelected] = useState(null); // { side: 'left' | 'right', pairIndex }

  const leftItems = question.leftItems || [];
  const rightItems = question.rightItems || [];
  const rawPairs = question.rawPairs || [];

  // Reverse lookup: rightPairIndex -> leftPairIndex
  const rightToLeft = {};
  Object.entries(map).forEach(([lIdx, rIdx]) => {
    rightToLeft[Number(rIdx)] = Number(lIdx);
  });

  // Assign deterministic badge number (1..N) to each linked pair
  const linkedLeftOrder = Object.keys(map)
    .map(Number)
    .sort((a, b) => a - b);

  const getPairSlot = (leftPairIndex) => {
    const pos = linkedLeftOrder.indexOf(leftPairIndex);
    if (pos === -1) return null;
    return {
      number: pos + 1,
      style: PAIR_COLORS[pos % PAIR_COLORS.length],
    };
  };

  const linkPair = (leftPairIndex, rightPairIndex) => {
    const next = { ...map };
    // Remove any existing link pointing to this rightPairIndex
    Object.keys(next).forEach((k) => {
      if (next[k] === rightPairIndex) {
        delete next[k];
      }
    });
    next[leftPairIndex] = rightPairIndex;
    onChange(next);
    setSelected(null);
  };

  const unlinkLeft = (leftPairIndex, e) => {
    if (e) e.stopPropagation();
    if (disabled) return;
    const next = { ...map };
    delete next[leftPairIndex];
    onChange(next);
  };

  const handleClickLeft = (pairIndex) => {
    if (disabled) return;
    if (selected?.side === 'right') {
      linkPair(pairIndex, selected.pairIndex);
    } else if (selected?.side === 'left' && selected.pairIndex === pairIndex) {
      setSelected(null);
    } else {
      setSelected({ side: 'left', pairIndex });
    }
  };

  const handleClickRight = (pairIndex) => {
    if (disabled) return;
    if (selected?.side === 'left') {
      linkPair(selected.pairIndex, pairIndex);
    } else if (selected?.side === 'right' && selected.pairIndex === pairIndex) {
      setSelected(null);
    } else {
      setSelected({ side: 'right', pairIndex });
    }
  };

  const rightByPairIdx = new Map(rightItems.map((r) => [r.pairIndex, r]));

  return (
    <div className="mt-7 space-y-5">
      <div className="flex items-center justify-between text-sm text-slate-500">
        <span>
          Đã nối: <strong className="text-slate-900">{linkedLeftOrder.length} / {rawPairs.length}</strong> cặp
        </span>
        {!disabled && linkedLeftOrder.length > 0 && (
          <button
            type="button"
            onClick={() => {
              onChange({});
              setSelected(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3.5 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-200"
          >
            <Unlink className="h-3.5 w-3.5" />
            Bỏ nối tất cả
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {/* Left Column */}
        <div className="space-y-3.5">
          <span className="block text-xs font-bold tracking-wide text-slate-500 uppercase sm:text-sm">
            Cột trái
          </span>
          {leftItems.map((item) => {
            const isPicked =
              selected?.side === 'left' && selected.pairIndex === item.pairIndex;
            const matchedRightIdx = map[item.pairIndex];
            const pairSlot = getPairSlot(item.pairIndex);
            const matchedRightObj =
              matchedRightIdx !== undefined ? rightByPairIdx.get(matchedRightIdx) : null;
            const expectedRight = rawPairs[item.pairIndex]?.right || '';
            const isPairCorrect =
              isRevealed && matchedRightObj && matchedRightObj.text === expectedRight;

            let cardStyle = 'border-slate-200 bg-white hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-sm';
            if (isRevealed) {
              cardStyle = isPairCorrect
                ? 'border-emerald-500 bg-emerald-50'
                : 'border-rose-400 bg-rose-50';
            } else if (isPicked) {
              cardStyle = 'border-indigo-600 bg-indigo-50 ring-2 ring-indigo-300 shadow-sm';
            } else if (pairSlot) {
              cardStyle = pairSlot.style.border;
            }

            return (
              <button
                key={item.id}
                type="button"
                disabled={disabled}
                onClick={() => handleClickLeft(item.pairIndex)}
                className={`flex w-full items-center justify-between gap-4 rounded-2xl border-2 p-5 text-left transition disabled:cursor-default disabled:hover:translate-y-0 ${cardStyle}`}
              >
                <div className="flex-1">
                  <span className="text-base leading-relaxed font-semibold text-slate-900 sm:text-lg">
                    {item.text}
                  </span>
                  {isRevealed && !isPairCorrect && (
                    <span className="mt-1.5 flex items-center gap-1.5 text-sm font-medium text-emerald-700">
                      <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                      Đúng: <strong>{expectedRight}</strong>
                    </span>
                  )}
                </div>

                {pairSlot && !isRevealed && (
                  <span className="inline-flex shrink-0 items-center gap-1.5">
                    <span
                      className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold ${pairSlot.style.badge}`}
                    >
                      {pairSlot.number}
                    </span>
                    {!disabled && (
                      <span
                        role="button"
                        tabIndex={0}
                        onClick={(e) => unlinkLeft(item.pairIndex, e)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') unlinkLeft(item.pairIndex, e);
                        }}
                        className="rounded-lg p-1 text-slate-500 hover:bg-white/80 hover:text-rose-600"
                        title="Hủy nối cặp này"
                      >
                        <X className="h-4 w-4" />
                      </span>
                    )}
                  </span>
                )}

                {isRevealed && (
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white ${
                      isPairCorrect ? 'bg-emerald-600' : 'bg-rose-600'
                    }`}
                  >
                    {isPairCorrect ? (
                      <Check className="h-4 w-4" />
                    ) : (
                      <X className="h-4 w-4" />
                    )}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Right Column */}
        <div className="space-y-3.5">
          <span className="flex items-center justify-between text-xs font-bold tracking-wide text-slate-500 uppercase sm:text-sm">
            <span>Cột phải</span>
            {rightItems.length > leftItems.length && (
              <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold tracking-normal text-amber-700 normal-case">
                Có {rightItems.length - leftItems.length} phương án nhiễu
              </span>
            )}
          </span>
          {rightItems.map((item) => {
            const isPicked =
              selected?.side === 'right' && selected.pairIndex === item.pairIndex;
            const linkedLeftIdx = rightToLeft[item.pairIndex];
            const pairSlot =
              linkedLeftIdx !== undefined ? getPairSlot(linkedLeftIdx) : null;
            const isPairCorrect =
              isRevealed &&
              linkedLeftIdx !== undefined &&
              rawPairs[linkedLeftIdx]?.right === item.text;
            const isWrongPickedDistractor =
              isRevealed && item.isDistractor && linkedLeftIdx !== undefined;

            let cardStyle = 'border-slate-200 bg-white hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-sm';
            if (isRevealed) {
              if (isPairCorrect) {
                cardStyle = 'border-emerald-500 bg-emerald-50';
              } else if (isWrongPickedDistractor) {
                cardStyle = 'border-rose-400 bg-rose-50';
              } else {
                cardStyle = 'border-slate-200 bg-slate-50/70';
              }
            } else if (isPicked) {
              cardStyle = 'border-indigo-600 bg-indigo-50 ring-2 ring-indigo-300 shadow-sm';
            } else if (pairSlot) {
              cardStyle = pairSlot.style.border;
            }

            return (
              <button
                key={item.id}
                type="button"
                disabled={disabled}
                onClick={() => handleClickRight(item.pairIndex)}
                className={`flex w-full items-center justify-between gap-4 rounded-2xl border-2 p-5 text-left transition disabled:cursor-default disabled:hover:translate-y-0 ${cardStyle}`}
              >
                <div className="flex items-center gap-3.5">
                  {pairSlot && !isRevealed && (
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${pairSlot.style.badge}`}
                    >
                      {pairSlot.number}
                    </span>
                  )}
                  <span className="text-base leading-relaxed font-medium text-slate-900 sm:text-lg">
                    {item.text}
                  </span>
                </div>

                {isRevealed && item.isDistractor && (
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
                      isWrongPickedDistractor
                        ? 'bg-rose-100 text-rose-700'
                        : 'bg-slate-200/80 text-slate-600'
                    }`}
                  >
                    Nhiễu
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3b. True / False Group (Keyboard input per statement: a., b., c., d.)
// ---------------------------------------------------------------------------
function TrueFalseGroupQuestionView({
  question,
  value,
  onChange,
  disabled,
  isRevealed,
  onEnterConfirm,
}) {
  const inputs = value && typeof value === 'object' ? value : {};
  const statements = question.statements || [];
  const inputRefs = useRef([]);

  // Auto-focus first statement (a.) whenever this question opens
  useEffect(() => {
    if (!disabled) {
      const timer = window.setTimeout(() => {
        inputRefs.current[0]?.focus();
      }, 30);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [question.id, disabled]);

  const validCount = statements.filter(
    (_, idx) => parseTrueFalseInput(inputs[idx]) !== null
  ).length;

  const handleTextChange = (idx, text) => {
    if (disabled) return;
    onChange({
      ...inputs,
      [idx]: text,
    });
  };

  const handleInputKeyDown = (idx, e) => {
    if (disabled || e.nativeEvent?.isComposing) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      if (idx + 1 < statements.length) {
        inputRefs.current[idx + 1]?.focus();
      } else {
        // On the last statement: submit if all valid, otherwise jump to first missing/invalid
        const firstMissing = statements.findIndex(
          (_, i) => parseTrueFalseInput(inputs[i]) === null
        );
        if (firstMissing === -1) {
          onEnterConfirm();
        } else {
          inputRefs.current[firstMissing]?.focus();
        }
      }
    }
  };

  return (
    <div className="mt-7 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-500">
        <span>
          Đã nhập hợp lệ:{' '}
          <strong className="text-slate-900">
            {validCount} / {statements.length}
          </strong>{' '}
          ý
        </span>
        <span className="text-xs text-slate-500">
          Gõ nhanh: <code className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-700">đ</code> / <code className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-700">d</code> / <code className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-700">đúng</code> hoặc <code className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-700">s</code> / <code className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-700">sai</code> • <kbd className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-700">Enter</kbd> để chuyển ý
        </span>
      </div>

      {statements.map((stmt, idx) => {
        const rawText = typeof inputs[idx] === 'string' ? inputs[idx] : '';
        const parsed = parseTrueFalseInput(rawText);
        const expected = Boolean(stmt.answer);
        const isRowCorrect = isRevealed && parsed === expected;
        const letter = getStatementLetter(idx);

        let rowStyle = 'border-slate-200 bg-white';
        let inputStyle =
          'border-slate-300 bg-white text-slate-900 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100';

        if (isRevealed) {
          if (isRowCorrect) {
            rowStyle = 'border-emerald-500 bg-emerald-50/75 ring-1 ring-emerald-400/50';
            inputStyle = 'border-emerald-500 bg-white text-emerald-900';
          } else {
            rowStyle = 'border-rose-500 bg-rose-50/75 ring-1 ring-rose-300/60';
            inputStyle = 'border-rose-500 bg-white text-rose-900';
          }
        } else if (parsed !== null) {
          rowStyle = 'border-indigo-200 bg-indigo-50/25';
          inputStyle =
            parsed === true
              ? 'border-emerald-400 bg-white text-slate-900 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100'
              : 'border-rose-300 bg-white text-slate-900 focus:border-rose-500 focus:ring-4 focus:ring-rose-100';
        }

        return (
          <div
            key={stmt.id || idx}
            className={`flex flex-col justify-between gap-4 rounded-2xl border-2 p-5 transition lg:flex-row lg:items-center ${rowStyle}`}
          >
            <div className="flex flex-1 items-start gap-4">
              <span
                className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-base font-bold text-white ${
                  isRevealed
                    ? isRowCorrect
                      ? 'bg-emerald-600'
                      : 'bg-rose-600'
                    : 'bg-slate-800'
                }`}
              >
                {letter}.
              </span>
              <div className="flex-1">
                <p className="text-lg leading-relaxed font-medium text-slate-900">
                  {stmt.text}
                </p>

                {isRevealed && (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {isRowCorrect ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-3 py-1 text-xs font-bold text-white">
                        <Check className="h-3.5 w-3.5" />
                        Chính xác ({expected ? 'Đúng' : 'Sai'})
                      </span>
                    ) : (
                      <>
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-3 py-1 text-xs font-semibold text-rose-800">
                          <X className="h-3.5 w-3.5" />
                          {rawText.trim()
                            ? `Bạn nhập: "${rawText.trim()}"`
                            : 'Chưa nhập đáp án'}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-3 py-1 text-xs font-bold text-white">
                          <Check className="h-3.5 w-3.5" />
                          Đáp án đúng: {expected ? 'Đúng' : 'Sai'}
                        </span>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="relative w-full shrink-0 lg:w-64">
              <input
                ref={(el) => {
                  inputRefs.current[idx] = el;
                }}
                type="text"
                disabled={disabled}
                value={rawText}
                onChange={(e) => handleTextChange(idx, e.target.value)}
                onKeyDown={(e) => handleInputKeyDown(idx, e)}
                placeholder="Nhập Đúng hoặc Sai..."
                className={`w-full rounded-xl border-2 py-3 pr-20 pl-4 text-base font-semibold transition focus:outline-none disabled:cursor-default ${inputStyle}`}
              />
              {!isRevealed && rawText.trim() !== '' && (
                <span
                  className={`pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg px-2 py-0.5 text-xs font-bold ${
                    parsed === true
                      ? 'bg-emerald-100 text-emerald-800'
                      : parsed === false
                        ? 'bg-rose-100 text-rose-800'
                        : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {parsed === true ? '→ Đúng' : parsed === false ? '→ Sai' : 'Đ/S?'}
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 4. Unified 6-Type Play Question Renderer
// ---------------------------------------------------------------------------
export default function PlayQuestionRenderer({
  question,
  answerState,
  onChangeAnswer,
  isRevealed,
  isTimedOut,
  latestAnswer,
  onEnterConfirm,
}) {
  const disabled = isRevealed || isTimedOut;
  const type = question.type || 'mcq';

  // MCQ / Checkbox
  if (type === 'mcq' || type === 'checkbox') {
    const isCheckbox = type === 'checkbox';
    const selectedIndices = Array.isArray(answerState) ? answerState : [];
    const selectedSet = new Set(selectedIndices);
    const correctDisplaySet = new Set(question.correctDisplayIndices || []);

    const handleToggle = (displayIdx) => {
      if (disabled) return;
      if (type === 'mcq') {
        onChangeAnswer([displayIdx]);
      } else {
        const next = selectedIndices.includes(displayIdx)
          ? selectedIndices.filter((item) => item !== displayIdx)
          : [...selectedIndices, displayIdx].sort((a, b) => a - b);
        onChangeAnswer(next);
      }
    };

    return (
      <div className="mt-7 space-y-4">
        {(question.displayOptions || []).map((option, displayIdx) => {
          const isSelected = selectedSet.has(displayIdx);
          const isCorrectOption = correctDisplaySet.has(displayIdx);

          let containerClass =
            'border-slate-200 bg-white text-slate-800 hover:-translate-y-0.5 hover:border-indigo-300 hover:bg-indigo-50/40 hover:shadow-sm';
          let badgeClass = 'border-slate-300 bg-slate-50 text-slate-600';

          if (isRevealed) {
            if (isCorrectOption) {
              containerClass =
                'border-emerald-500 bg-emerald-50 text-emerald-950 ring-1 ring-emerald-500';
              badgeClass = 'border-emerald-600 bg-emerald-600 text-white';
            } else if (isSelected && !isCorrectOption) {
              containerClass =
                'border-rose-500 bg-rose-50 text-rose-950 ring-1 ring-rose-500';
              badgeClass = 'border-rose-600 bg-rose-600 text-white';
            } else {
              containerClass = 'border-slate-200 bg-slate-50/60 text-slate-500 opacity-75';
              badgeClass = 'border-slate-200 bg-white text-slate-400';
            }
          } else if (isSelected) {
            containerClass =
              'border-indigo-500 bg-indigo-50/70 text-indigo-950 ring-1 ring-indigo-500 shadow-xs';
            badgeClass = 'border-indigo-600 bg-indigo-600 text-white';
          }

          return (
            <button
              key={`${question.id}-${option.originalIndex}`}
              type="button"
              disabled={disabled}
              onClick={() => handleToggle(displayIdx)}
              className={`flex w-full items-center justify-between gap-4 rounded-2xl border-2 p-5 text-left transition disabled:cursor-default disabled:hover:translate-y-0 ${containerClass}`}
            >
              <div className="flex items-center gap-4">
                <span
                  className={`flex h-10 w-10 shrink-0 items-center justify-center border-2 text-base font-bold transition ${
                    isCheckbox ? 'rounded-xl' : 'rounded-full'
                  } ${badgeClass}`}
                >
                  {getOptionLabel(displayIdx)}
                </span>
                <span className="text-lg leading-relaxed font-medium">
                  {option.text}
                </span>
              </div>

              {isRevealed && isCorrectOption && (
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-100 px-3.5 py-1.5 text-sm font-semibold text-emerald-800">
                  <Check className="h-4 w-4" />
                  Đáp án đúng
                </span>
              )}
              {isRevealed && isSelected && !isCorrectOption && (
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-rose-100 px-3.5 py-1.5 text-sm font-semibold text-rose-800">
                  <X className="h-4 w-4" />
                  Bạn chọn sai
                </span>
              )}
            </button>
          );
        })}
      </div>
    );
  }

  // Fill Blank
  if (type === 'fill_blank') {
    const textVal = typeof answerState === 'string' ? answerState : '';
    const isCorrect = Boolean(latestAnswer?.is_correct);

    return (
      <div className="mt-7 space-y-4">
        <input
          key={question.id}
          type="text"
          autoFocus
          disabled={disabled}
          value={textVal}
          onChange={(e) => onChangeAnswer(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !disabled && textVal.trim()) {
              e.preventDefault();
              onEnterConfirm();
            }
          }}
          placeholder="Nhập câu trả lời của bạn tại đây..."
          className={`w-full rounded-2xl border-2 px-5 py-4 text-lg font-semibold transition focus:outline-none ${
            isRevealed
              ? isCorrect
                ? 'border-emerald-500 bg-emerald-50 text-emerald-950'
                : 'border-rose-500 bg-rose-50 text-rose-950'
              : 'border-slate-300 bg-white text-slate-900 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100'
          }`}
        />

        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-500">
          <span>
            {question.caseSensitive
              ? 'Lưu ý: Đáp án này CÓ phân biệt chữ HOA / chữ thường.'
              : 'Không phân biệt chữ hoa / chữ thường.'}
          </span>
          {!disabled && <span>Nhấn Enter để xác nhận nhanh</span>}
        </div>

        {isRevealed && (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 text-base">
            <span className="font-semibold text-emerald-900">Đáp án được chấp nhận: </span>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {(question.acceptedAnswers || []).map((ans, idx) => (
                <span
                  key={idx}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-sm font-bold text-white"
                >
                  <Check className="h-4 w-4" />
                  {ans}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // Match
  if (type === 'match') {
    return (
      <MatchQuestionView
        question={question}
        value={answerState}
        onChange={onChangeAnswer}
        disabled={disabled}
        isRevealed={isRevealed}
      />
    );
  }

  // Reorder
  if (type === 'reorder') {
    return (
      <ReorderQuestionView
        question={question}
        value={answerState}
        onChange={onChangeAnswer}
        disabled={disabled}
        isRevealed={isRevealed}
      />
    );
  }

  // Drag & Drop
  if (type === 'drag_drop') {
    return (
      <DragDropQuestionView
        question={question}
        value={answerState}
        onChange={onChangeAnswer}
        disabled={disabled}
        isRevealed={isRevealed}
      />
    );
  }

  // True / False Group
  if (type === 'true_false_group') {
    return (
      <TrueFalseGroupQuestionView
        question={question}
        value={answerState}
        onChange={onChangeAnswer}
        disabled={disabled}
        isRevealed={isRevealed}
        onEnterConfirm={onEnterConfirm}
      />
    );
  }

  return null;
}
