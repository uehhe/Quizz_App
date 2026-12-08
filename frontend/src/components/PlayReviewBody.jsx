import { ArrowRight, Check, X } from 'lucide-react';
import {
  evaluateDragDropSlots,
  getOptionLabel,
  getStatementLetter,
  parseColumnDragDropBlocks,
  parseDragDropTemplate,
} from '../utils/shuffle';

export default function PlayReviewBody({ item }) {
  const { question, answerSnapshot, user_answer_json, is_correct } = item;
  const type = question.type || 'mcq';

  // 1. MCQ & Checkbox
  if (type === 'mcq' || type === 'checkbox') {
    const selectedDisplayIndices = Array.isArray(answerSnapshot) ? answerSnapshot : [];
    const correctSet = new Set(question.correctDisplayIndices || []);
    const selectedSet = new Set(selectedDisplayIndices);

    return (
      <>
        {selectedDisplayIndices.length === 0 && (
          <p className="mt-2 text-xs font-medium text-rose-600">
            Bạn chưa chọn đáp án nào cho câu hỏi này.
          </p>
        )}
        <div className="mt-4 space-y-2">
          {(question.displayOptions || []).map((option, displayIdx) => {
            const isSelected = selectedSet.has(displayIdx);
            const isCorrectOption = correctSet.has(displayIdx);

            let rowStyle = 'border-slate-200 bg-slate-50/50 text-slate-700';
            let labelStyle = 'bg-white text-slate-500 ring-1 ring-slate-200';

            if (isCorrectOption) {
              rowStyle = 'border-emerald-300 bg-emerald-50/80 text-emerald-950';
              labelStyle = 'bg-emerald-600 text-white';
            } else if (isSelected && !isCorrectOption) {
              rowStyle = 'border-rose-300 bg-rose-50/80 text-rose-950';
              labelStyle = 'bg-rose-600 text-white';
            }

            return (
              <div
                key={option.originalIndex}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-sm ${rowStyle}`}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-bold ${labelStyle}`}
                  >
                    {getOptionLabel(displayIdx)}
                  </span>
                  <span className="font-medium">{option.text}</span>
                </div>

                <div className="flex items-center gap-1.5">
                  {isSelected && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        isCorrectOption
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      Bạn chọn
                    </span>
                  )}
                  {isCorrectOption && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                      <Check className="h-3 w-3" />
                      Đáp án đúng
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </>
    );
  }

  // 2. Fill Blank
  if (type === 'fill_blank') {
    const userText = typeof user_answer_json === 'string' ? user_answer_json : '';
    const accepted = question.acceptedAnswers || question.data_json?.accepted_answers || [];
    return (
      <div className="mt-4 space-y-2.5 text-sm">
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-2.5 ${
            is_correct
              ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
              : 'border-rose-300 bg-rose-50 text-rose-950'
          }`}
        >
          <span>
            <strong className="mr-1.5">Câu trả lời của bạn:</strong>
            {userText ? userText : <em className="opacity-70">(Chưa nhập)</em>}
          </span>
          {is_correct ? (
            <Check className="h-4 w-4 text-emerald-600" />
          ) : (
            <X className="h-4 w-4 text-rose-600" />
          )}
        </div>

        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 px-4 py-2.5">
          <span className="mr-2 font-semibold text-emerald-900">Đáp án đúng:</span>
          {accepted.map((ans, idx) => (
            <span
              key={idx}
              className="mr-1.5 inline-flex rounded-md bg-emerald-600 px-2.5 py-0.5 text-xs font-bold text-white"
            >
              {ans}
            </span>
          ))}
        </div>
      </div>
    );
  }

  // 3. Match
  if (type === 'match') {
    const userPairs = answerSnapshot?.userPairs || [];
    return (
      <div className="mt-4 space-y-2">
        {userPairs.map((pair, idx) => (
          <div
            key={idx}
            className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-sm ${
              pair.isCorrect
                ? 'border-emerald-300 bg-emerald-50/70 text-emerald-950'
                : 'border-rose-300 bg-rose-50/70 text-rose-950'
            }`}
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{pair.left}</span>
              <ArrowRight className="h-4 w-4 opacity-60" />
              <span className={pair.right ? 'font-medium' : 'italic opacity-70'}>
                {pair.right || '(Chưa nối)'}
              </span>
            </div>

            {pair.isCorrect ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                <Check className="h-3 w-3" /> Đúng
              </span>
            ) : (
              <span className="rounded-lg bg-white px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
                Đáp án đúng: {pair.expectedRight}
              </span>
            )}
          </div>
        ))}
      </div>
    );
  }

  // 4. Reorder
  if (type === 'reorder') {
    const userOrder = Array.isArray(user_answer_json) ? user_answer_json : [];
    const correctOrder = question.correctItems || question.data_json?.items || [];

    return (
      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
          <span className="mb-2 block text-xs font-bold text-slate-600 uppercase">
            Thứ tự bạn xếp
          </span>
          <div className="space-y-1.5">
            {userOrder.map((text, idx) => {
              const ok = text === correctOrder[idx];
              return (
                <div
                  key={idx}
                  className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                    ok
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                      : 'border-rose-200 bg-rose-50 text-rose-900'
                  }`}
                >
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded font-bold text-white ${
                      ok ? 'bg-emerald-600' : 'bg-rose-600'
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <span>{text}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5">
          <span className="mb-2 block text-xs font-bold text-emerald-800 uppercase">
            Thứ tự đúng
          </span>
          <div className="space-y-1.5">
            {correctOrder.map((text, idx) => (
              <div
                key={idx}
                className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
              >
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-emerald-600 font-bold text-white">
                  {idx + 1}
                </span>
                <span>{text}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // 5. Drag & Drop
  if (type === 'drag_drop') {
    const template = question.template || question.data_json?.template || '';
    const blanks = question.blanks || question.data_json?.blanks || [];
    const groups = question.groups || question.data_json?.groups || null;
    const userWords = Array.isArray(user_answer_json) ? user_answer_json : [];
    const { slotResults } = evaluateDragDropSlots(blanks, userWords, groups);
    const columnBlocks = parseColumnDragDropBlocks(template, groups);

    if (columnBlocks) {
      return (
        <div
          className={`mt-4 grid grid-cols-1 gap-3 ${
            columnBlocks.length >= 3 ? 'md:grid-cols-3' : 'md:grid-cols-2'
          }`}
        >
          {columnBlocks.map((col, colIdx) => (
            <div
              key={colIdx}
              className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
            >
              <p className="mb-2 border-b border-slate-200 pb-1.5 text-xs font-bold text-slate-800">
                {col.title}
              </p>
              <div className="space-y-1.5">
                {col.indices.map((slotIdx) => {
                  const userWord = userWords[slotIdx] || '';
                  const res = slotResults[slotIdx] || {
                    isCorrect: false,
                    expectedHint: blanks[slotIdx] || '',
                  };
                  return (
                    <div
                      key={slotIdx}
                      className={`flex flex-wrap items-center justify-between gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                        res.isCorrect
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                          : 'border-rose-200 bg-rose-50 text-rose-900'
                      }`}
                    >
                      <span>{userWord || '(Trống)'}</span>
                      {res.isCorrect ? (
                        <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      ) : (
                        <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-bold text-emerald-800">
                          Đúng: {res.expectedHint}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      );
    }

    const segments = parseDragDropTemplate(template);

    return (
      <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-sm leading-loose whitespace-pre-line text-slate-900">
        {segments.map((seg, idx) => {
          if (seg.kind === 'text') return <span key={idx}>{seg.value}</span>;
          const userWord = userWords[seg.index] || '';
          const res = slotResults[seg.index] || {
            isCorrect: false,
            expectedHint: blanks[seg.index] || '',
          };
          return (
            <span key={idx} className="mx-1 inline-flex items-center gap-1">
              <span
                className={`inline-flex items-center rounded-lg px-2.5 py-0.5 text-xs font-bold ${
                  res.isCorrect
                    ? 'bg-emerald-600 text-white'
                    : 'bg-rose-600 text-white'
                }`}
              >
                {userWord || '(Trống)'}
              </span>
              {!res.isCorrect && (
                <span className="inline-flex items-center rounded-lg bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-800">
                  Đúng: {res.expectedHint}
                </span>
              )}
            </span>
          );
        })}
      </div>
    );
  }

  // 6. True / False Group
  if (type === 'true_false_group') {
    const rows = Array.isArray(answerSnapshot) ? answerSnapshot : [];
    return (
      <div className="mt-4 space-y-2">
        {rows.map((row, idx) => (
          <div
            key={idx}
            className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-sm ${
              row.isCorrect
                ? 'border-emerald-300 bg-emerald-50/75 text-emerald-950'
                : 'border-rose-300 bg-rose-50/75 text-rose-950'
            }`}
          >
            <div className="flex items-start gap-2.5">
              <span
                className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-bold text-white ${
                  row.isCorrect ? 'bg-emerald-600' : 'bg-rose-600'
                }`}
              >
                {getStatementLetter(idx)}.
              </span>
              <span className="font-medium">{row.text}</span>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  row.isCorrect
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-rose-100 text-rose-800'
                }`}
              >
                Bạn nhập:{' '}
                {row.userAnswer === null
                  ? row.rawInput
                    ? `"${row.rawInput}"`
                    : '(Chưa nhập)'
                  : row.userAnswer
                    ? 'Đúng'
                    : 'Sai'}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                <Check className="h-3 w-3" />
                Đáp án: {row.expectedAnswer ? 'Đúng' : 'Sai'}
              </span>
            </div>
          </div>
        ))}
      </div>
    );
  }

  return null;
}
