import { ArrowRight, Check } from 'lucide-react';
import {
  getOptionLabel,
  getStatementLetter,
  parseColumnDragDropBlocks,
  parseDragDropTemplate,
} from '../utils/shuffle';

export default function QuestionPreviewBody({ question }) {
  const type = question.type || 'mcq';
  const data = question.data_json || {};

  if (type === 'mcq' || type === 'checkbox') {
    const options = data.options || [];
    const correctSet = new Set(data.correct || []);

    return (
      <div className="mt-3.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {options.map((optText, optIdx) => {
          const isCorrect = correctSet.has(optIdx);
          return (
            <div
              key={optIdx}
              className={`flex items-start gap-2.5 rounded-xl border px-3 py-2 text-sm ${
                isCorrect
                  ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                  : 'border-slate-200 bg-slate-50/50 text-slate-700'
              }`}
            >
              <span
                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[11px] font-bold ${
                  isCorrect
                    ? 'bg-emerald-600 text-white'
                    : 'bg-white text-slate-500 ring-1 ring-slate-200'
                }`}
              >
                {isCorrect ? <Check className="h-3.5 w-3.5" /> : getOptionLabel(optIdx)}
              </span>
              <span className="leading-snug">{optText}</span>
            </div>
          );
        })}
      </div>
    );
  }

  if (type === 'fill_blank') {
    const accepted = data.accepted_answers || [];
    return (
      <div className="mt-3.5 rounded-xl border border-teal-200/80 bg-teal-50/40 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-teal-800">
            Đáp án chấp nhận:
          </span>
          {accepted.map((ans, idx) => (
            <span
              key={idx}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-0.5 text-xs font-semibold text-white"
            >
              <Check className="h-3 w-3" />
              {ans}
            </span>
          ))}
          <span className="ml-auto rounded-md bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-slate-200">
            {data.case_sensitive ? 'Phân biệt HOA/thường' : 'Không phân biệt hoa/thường'}
          </span>
        </div>
      </div>
    );
  }

  if (type === 'match') {
    const pairs = data.pairs || [];
    const distractors = data.distractors || [];
    return (
      <div className="mt-3.5 space-y-2">
        {pairs.map((pair, idx) => (
          <div
            key={idx}
            className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-xl border border-amber-200/80 bg-amber-50/40 px-3 py-2 text-sm"
          >
            <span className="font-semibold text-slate-800">{pair.left}</span>
            <ArrowRight className="h-4 w-4 text-amber-600" />
            <span className="font-medium text-emerald-800">{pair.right}</span>
          </div>
        ))}
        {distractors.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2">
            <span className="text-xs font-semibold text-slate-500">Phương án nhiễu:</span>
            {distractors.map((word, idx) => (
              <span
                key={idx}
                className="rounded-lg bg-white px-2 py-0.5 text-xs font-medium text-slate-600 ring-1 ring-slate-200"
              >
                {word}
              </span>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (type === 'true_false_group') {
    const statements = data.statements || [];
    return (
      <div className="mt-3.5 space-y-2">
        {statements.map((stmt, idx) => (
          <div
            key={idx}
            className="flex items-start justify-between gap-3 rounded-xl border border-cyan-200/80 bg-cyan-50/35 px-3 py-2 text-sm"
          >
            <div className="flex items-start gap-2.5">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-cyan-700 text-[11px] font-bold text-white">
                {getStatementLetter(idx)}.
              </span>
              <span className="text-slate-800">{stmt.text}</span>
            </div>
            <span
              className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                stmt.answer
                  ? 'bg-emerald-600 text-white'
                  : 'bg-rose-600 text-white'
              }`}
            >
              {stmt.answer ? 'Đúng' : 'Sai'}
            </span>
          </div>
        ))}
      </div>
    );
  }

  if (type === 'reorder') {
    const items = data.items || [];
    return (
      <div className="mt-3.5 space-y-1.5">
        {items.map((item, idx) => (
          <div
            key={idx}
            className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-800"
          >
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-rose-600 text-[11px] font-bold text-white">
              {idx + 1}
            </span>
            <span className="font-medium">{item}</span>
          </div>
        ))}
      </div>
    );
  }

  if (type === 'drag_drop') {
    const segments = parseDragDropTemplate(data.template || '');
    const blanks = data.blanks || [];
    const distractors = data.distractors || [];
    const columnBlocks = parseColumnDragDropBlocks(data.template || '', data.groups);

    return (
      <div className="mt-3.5 space-y-2.5 rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-3.5 text-sm">
        {columnBlocks ? (
          <div
            className={`grid grid-cols-1 gap-2.5 ${
              columnBlocks.length >= 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
            }`}
          >
            {columnBlocks.map((col, colIdx) => (
              <div
                key={colIdx}
                className="rounded-lg border border-indigo-200/70 bg-white/80 p-2.5"
              >
                <p className="mb-1.5 text-xs font-bold text-indigo-900">{col.title}</p>
                <div className="flex flex-wrap gap-1.5">
                  {col.indices.map((blankIdx) => (
                    <span
                      key={blankIdx}
                      className="inline-flex items-center rounded-lg bg-emerald-600 px-2.5 py-0.5 text-xs font-bold text-white"
                    >
                      {blanks[blankIdx] ?? `{{${blankIdx}}}`}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="leading-relaxed whitespace-pre-line text-slate-800">
            {segments.map((seg, idx) =>
              seg.kind === 'text' ? (
                <span key={idx}>{seg.value}</span>
              ) : (
                <span
                  key={idx}
                  className="mx-1 inline-flex items-center rounded-lg bg-emerald-600 px-2.5 py-0.5 text-xs font-bold text-white"
                >
                  {blanks[seg.index] ?? `{{${seg.index}}}`}
                </span>
              )
            )}
          </p>
        )}

        {distractors.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-indigo-100 pt-2">
            <span className="text-xs font-semibold text-slate-500">Từ gây nhiễu:</span>
            {distractors.map((word, idx) => (
              <span
                key={idx}
                className="rounded-lg bg-white px-2 py-0.5 text-xs font-medium text-slate-600 ring-1 ring-slate-200"
              >
                {word}
              </span>
            ))}
          </div>
        )}
      </div>
    );
  }

  return null;
}
