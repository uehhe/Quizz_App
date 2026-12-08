import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCheck,
  CheckSquare,
  CircleDot,
  Clock,
  Link2,
  ListOrdered,
  Plus,
  Sparkles,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import {
  getOptionLabel,
  getStatementLetter,
  parseDragDropTemplate,
} from '../utils/shuffle';

const TIME_PRESETS = [15, 30, 45, 60, 90];

const TYPE_OPTIONS = [
  { key: 'mcq', label: '1 đáp án', icon: CircleDot },
  { key: 'checkbox', label: 'Nhiều đáp án', icon: CheckSquare },
  { key: 'true_false_group', label: 'Nhập Đúng/Sai từng ý (a, b, c...)', icon: CheckCheck },
  { key: 'fill_blank', label: 'Điền 1 ô (fill_blank)', icon: Type },
  { key: 'match', label: 'Nối cặp', icon: Link2 },
  { key: 'reorder', label: 'Sắp xếp', icon: ListOrdered },
  { key: 'drag_drop', label: 'Kéo thả', icon: Sparkles },
];

function buildInitialState(initialQuestion) {
  const base = {
    type: 'mcq',
    content: '',
    time_limit: 0,
    explanation: '',
    // mcq / checkbox
    options: ['', '', '', ''],
    correct: [0],
    // fill_blank
    accepted_answers: [''],
    case_sensitive: false,
    // match
    pairs: [
      { left: '', right: '' },
      { left: '', right: '' },
      { left: '', right: '' },
    ],
    match_distractors: [],
    // true_false_group
    statements: [
      { text: '', answer: true },
      { text: '', answer: false },
    ],
    // reorder
    items: ['', '', ''],
    // drag_drop
    template: 'Ví dụ: Thủ đô của {{0}} là {{1}}.',
    blanks: ['', ''],
    distractors: [''],
    groups: null,
  };

  if (!initialQuestion) return base;

  const data = initialQuestion.data_json || {};
  const type = initialQuestion.type || 'mcq';

  return {
    ...base,
    type,
    content: initialQuestion.content || '',
    time_limit: initialQuestion.time_limit ?? 0,
    explanation: initialQuestion.explanation || '',
    options: Array.isArray(data.options) && data.options.length >= 2
      ? [...data.options]
      : base.options,
    correct: Array.isArray(data.correct) && data.correct.length > 0
      ? [...data.correct]
      : base.correct,
    accepted_answers:
      Array.isArray(data.accepted_answers) && data.accepted_answers.length > 0
        ? [...data.accepted_answers]
        : base.accepted_answers,
    case_sensitive: Boolean(data.case_sensitive),
    pairs:
      Array.isArray(data.pairs) && data.pairs.length >= 2
        ? data.pairs.map((p) => ({ left: p.left || '', right: p.right || '' }))
        : base.pairs,
    match_distractors:
      type === 'match' && Array.isArray(data.distractors)
        ? [...data.distractors]
        : [],
    statements:
      Array.isArray(data.statements) && data.statements.length >= 1
        ? data.statements.map((s) => ({ text: s.text || '', answer: Boolean(s.answer) }))
        : base.statements,
    items:
      Array.isArray(data.items) && data.items.length >= 2
        ? [...data.items]
        : base.items,
    template: typeof data.template === 'string' && data.template ? data.template : base.template,
    blanks:
      Array.isArray(data.blanks) && data.blanks.length > 0
        ? [...data.blanks]
        : base.blanks,
    distractors: Array.isArray(data.distractors) ? [...data.distractors] : [],
    groups:
      type === 'drag_drop' && Array.isArray(data.groups) && data.groups.length > 0
        ? data.groups.map((g) => (Array.isArray(g) ? [...g] : []))
        : null,
  };
}

export default function QuestionFormModal({
  isOpen,
  initialQuestion = null,
  isSaving = false,
  onSave,
  onClose,
}) {
  const [form, setForm] = useState(() => buildInitialState(initialQuestion));
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setForm(buildInitialState(initialQuestion));
      setError('');
    }
  }, [isOpen, initialQuestion]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !isSaving) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSaving, onClose]);

  if (!isOpen) return null;

  const handleTypeChange = (nextType) => {
    setForm((prev) => {
      let nextCorrect = prev.correct;
      if (nextType === 'mcq') {
        nextCorrect = prev.correct.length > 0 ? [prev.correct[0]] : [0];
      }
      return {
        ...prev,
        type: nextType,
        correct: nextCorrect,
      };
    });
    setError('');
  };

  // --- MCQ / Checkbox handlers ---
  const handleOptionChange = (index, value) => {
    setForm((prev) => {
      const next = [...prev.options];
      next[index] = value;
      return { ...prev, options: next };
    });
  };

  const handleToggleCorrect = (index) => {
    setForm((prev) => {
      if (prev.type === 'mcq') return { ...prev, correct: [index] };
      const exists = prev.correct.includes(index);
      const nextCorrect = exists
        ? prev.correct.filter((i) => i !== index)
        : [...prev.correct, index].sort((a, b) => a - b);
      return { ...prev, correct: nextCorrect };
    });
    setError('');
  };

  const handleAddOption = () => {
    if (form.options.length >= 8) return;
    setForm((prev) => ({ ...prev, options: [...prev.options, ''] }));
  };

  const handleRemoveOption = (indexToRemove) => {
    if (form.options.length <= 2) return;
    setForm((prev) => {
      const nextOptions = prev.options.filter((_, idx) => idx !== indexToRemove);
      let nextCorrect = prev.correct
        .filter((idx) => idx !== indexToRemove)
        .map((idx) => (idx > indexToRemove ? idx - 1 : idx));
      if (nextCorrect.length === 0 && prev.type === 'mcq') nextCorrect = [0];
      return { ...prev, options: nextOptions, correct: nextCorrect };
    });
  };

  // --- Fill Blank handlers ---
  const handleAcceptedChange = (idx, value) => {
    setForm((prev) => {
      const next = [...prev.accepted_answers];
      next[idx] = value;
      return { ...prev, accepted_answers: next };
    });
  };

  const handleAddAccepted = () => {
    setForm((prev) => ({ ...prev, accepted_answers: [...prev.accepted_answers, ''] }));
  };

  const handleRemoveAccepted = (idx) => {
    if (form.accepted_answers.length <= 1) return;
    setForm((prev) => ({
      ...prev,
      accepted_answers: prev.accepted_answers.filter((_, i) => i !== idx),
    }));
  };

  // --- Match pairs handlers ---
  const handlePairChange = (idx, side, value) => {
    setForm((prev) => {
      const next = prev.pairs.map((p, i) => (i === idx ? { ...p, [side]: value } : p));
      return { ...prev, pairs: next };
    });
  };

  const handleAddPair = () => {
    if (form.pairs.length >= 8) return;
    setForm((prev) => ({ ...prev, pairs: [...prev.pairs, { left: '', right: '' }] }));
  };

  const handleRemovePair = (idx) => {
    if (form.pairs.length <= 2) return;
    setForm((prev) => ({ ...prev, pairs: prev.pairs.filter((_, i) => i !== idx) }));
  };

  const handleAddMatchDistractor = () => {
    setForm((prev) => ({
      ...prev,
      match_distractors: [...prev.match_distractors, ''],
    }));
  };

  const handleMatchDistractorChange = (idx, value) => {
    setForm((prev) => {
      const next = [...prev.match_distractors];
      next[idx] = value;
      return { ...prev, match_distractors: next };
    });
  };

  const handleRemoveMatchDistractor = (idx) => {
    setForm((prev) => ({
      ...prev,
      match_distractors: prev.match_distractors.filter((_, i) => i !== idx),
    }));
  };

  // --- True / False Group handlers ---
  const handleStatementChange = (idx, field, value) => {
    setForm((prev) => ({
      ...prev,
      statements: prev.statements.map((s, i) =>
        i === idx ? { ...s, [field]: value } : s
      ),
    }));
  };

  const handleAddStatement = () => {
    if (form.statements.length >= 10) return;
    setForm((prev) => ({
      ...prev,
      statements: [...prev.statements, { text: '', answer: true }],
    }));
  };

  const handleRemoveStatement = (idx) => {
    if (form.statements.length <= 1) return;
    setForm((prev) => ({
      ...prev,
      statements: prev.statements.filter((_, i) => i !== idx),
    }));
  };

  // --- Reorder handlers ---
  const handleReorderItemChange = (idx, value) => {
    setForm((prev) => {
      const next = [...prev.items];
      next[idx] = value;
      return { ...prev, items: next };
    });
  };

  const handleMoveReorderItem = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= form.items.length) return;
    setForm((prev) => {
      const next = [...prev.items];
      [next[idx], next[target]] = [next[target], next[idx]];
      return { ...prev, items: next };
    });
  };

  const handleAddReorderItem = () => {
    if (form.items.length >= 10) return;
    setForm((prev) => ({ ...prev, items: [...prev.items, ''] }));
  };

  const handleRemoveReorderItem = (idx) => {
    if (form.items.length <= 2) return;
    setForm((prev) => ({ ...prev, items: prev.items.filter((_, i) => i !== idx) }));
  };

  // --- Drag & Drop handlers ---
  const handleAddBlank = () => {
    const nextIdx = form.blanks.length;
    setForm((prev) => {
      const token = `{{${nextIdx}}}`;
      const nextTemplate = prev.template.includes(token)
        ? prev.template
        : `${prev.template.trim()} ${token}`.trim();
      return {
        ...prev,
        template: nextTemplate,
        blanks: [...prev.blanks, ''],
      };
    });
  };

  const handleRemoveBlank = (idxToRemove) => {
    if (form.blanks.length <= 1) return;
    setForm((prev) => {
      const nextBlanks = prev.blanks.filter((_, idx) => idx !== idxToRemove);
      // Rebuild placeholder numbering cleanly inside template
      let updatedTemplate = prev.template.replaceAll(`{{${idxToRemove}}}`, '');
      for (let i = idxToRemove + 1; i < prev.blanks.length; i += 1) {
        updatedTemplate = updatedTemplate.replaceAll(`{{${i}}}`, `{{${i - 1}}}`);
      }
      const nextGroups = Array.isArray(prev.groups)
        ? prev.groups
            .map((grp) =>
              grp
                .filter((i) => i !== idxToRemove)
                .map((i) => (i > idxToRemove ? i - 1 : i))
            )
            .filter((grp) => grp.length > 0)
        : null;
      return {
        ...prev,
        template: updatedTemplate.replace(/\s{2,}/g, ' ').trim(),
        blanks: nextBlanks,
        groups: nextGroups && nextGroups.length > 0 ? nextGroups : null,
      };
    });
  };

  const handleBlankChange = (idx, value) => {
    setForm((prev) => {
      const next = [...prev.blanks];
      next[idx] = value;
      return { ...prev, blanks: next };
    });
  };

  const handleInsertPlaceholder = (idx) => {
    const token = `{{${idx}}}`;
    setForm((prev) => ({
      ...prev,
      template: prev.template.includes(token)
        ? prev.template
        : `${prev.template}${prev.template.endsWith(' ') || !prev.template ? '' : ' '}${token}`,
    }));
  };

  const handleDistractorChange = (idx, value) => {
    setForm((prev) => {
      const next = [...prev.distractors];
      next[idx] = value;
      return { ...prev, distractors: next };
    });
  };

  const handleAddDistractor = () => {
    setForm((prev) => ({ ...prev, distractors: [...prev.distractors, ''] }));
  };

  const handleRemoveDistractor = (idx) => {
    setForm((prev) => ({
      ...prev,
      distractors: prev.distractors.filter((_, i) => i !== idx),
    }));
  };

  // --- Submit & validation ---
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSaving) return;
    setError('');

    const trimmedContent = form.content.trim();
    if (!trimmedContent) {
      setError('Vui lòng nhập nội dung câu hỏi.');
      return;
    }

    const numericTime = form.time_limit === '' ? 0 : Number(form.time_limit);
    if (!Number.isFinite(numericTime) || numericTime < 0 || numericTime > 3600) {
      setError('Thời gian giới hạn phải là 0 (không giới hạn) hoặc từ 1 đến 3600 giây.');
      return;
    }

    let data_json = {};

    if (form.type === 'mcq' || form.type === 'checkbox') {
      const trimmedOptions = form.options.map((opt) => opt.trim());
      if (trimmedOptions.some((opt) => !opt)) {
        setError('Vui lòng nhập đầy đủ nội dung cho tất cả các đáp án (hoặc xóa đáp án trống).');
        return;
      }
      if (form.correct.length === 0) {
        setError('Vui lòng chọn ít nhất một đáp án đúng.');
        return;
      }
      if (form.type === 'mcq' && form.correct.length !== 1) {
        setError('Câu hỏi dạng 1 đáp án đúng (mcq) chỉ được chọn đúng 1 đáp án.');
        return;
      }
      data_json = {
        options: trimmedOptions,
        correct: [...form.correct].sort((a, b) => a - b),
      };
    } else if (form.type === 'fill_blank') {
      const cleaned = form.accepted_answers.map((a) => a.trim()).filter(Boolean);
      if (cleaned.length === 0) {
        setError('Vui lòng nhập ít nhất 1 đáp án được chấp nhận.');
        return;
      }
      data_json = {
        accepted_answers: cleaned,
        case_sensitive: Boolean(form.case_sensitive),
      };
    } else if (form.type === 'match') {
      const cleanedPairs = form.pairs.map((p) => ({
        left: p.left.trim(),
        right: p.right.trim(),
      }));
      if (cleanedPairs.length < 2 || cleanedPairs.some((p) => !p.left || !p.right)) {
        setError('Vui lòng nhập đầy đủ vế trái và vế phải cho tất cả các cặp (tối thiểu 2 cặp).');
        return;
      }
      const cleanedMatchDist = form.match_distractors
        .map((d) => d.trim())
        .filter(Boolean);
      data_json = {
        pairs: cleanedPairs,
        ...(cleanedMatchDist.length > 0 ? { distractors: cleanedMatchDist } : {}),
      };
    } else if (form.type === 'true_false_group') {
      const cleanedStatements = form.statements.map((s) => ({
        text: s.text.trim(),
        answer: Boolean(s.answer),
      }));
      if (cleanedStatements.length === 0 || cleanedStatements.some((s) => !s.text)) {
        setError('Vui lòng nhập đầy đủ nội dung cho tất cả các phát biểu Đúng/Sai.');
        return;
      }
      data_json = { statements: cleanedStatements };
    } else if (form.type === 'reorder') {
      const cleanedItems = form.items.map((item) => item.trim());
      if (cleanedItems.length < 2 || cleanedItems.some((i) => !i)) {
        setError('Vui lòng nhập đầy đủ nội dung cho tất cả các bước (tối thiểu 2 bước).');
        return;
      }
      data_json = { items: cleanedItems };
    } else if (form.type === 'drag_drop') {
      const template = form.template.trim();
      const cleanedBlanks = form.blanks.map((b) => b.trim());
      const cleanedDistractors = form.distractors.map((d) => d.trim()).filter(Boolean);
      if (!template) {
        setError('Vui lòng nhập câu mẫu (template) chứa các vị trí {{0}}, {{1}}...');
        return;
      }
      if (cleanedBlanks.length === 0 || cleanedBlanks.some((b) => !b)) {
        setError('Vui lòng nhập đáp án đúng cho tất cả các ô trống.');
        return;
      }
      for (let i = 0; i < cleanedBlanks.length; i += 1) {
        if (!template.includes(`{{${i}}}`)) {
          setError(`Câu mẫu đang thiếu vị trí {{${i}}}. Hãy chèn {{${i}}} vào câu mẫu.`);
          return;
        }
      }
      const validGroups =
        Array.isArray(form.groups) &&
        form.groups.length > 0 &&
        form.groups.every(
          (grp) =>
            Array.isArray(grp) &&
            grp.length > 0 &&
            grp.every((idx) => Number.isInteger(idx) && idx >= 0 && idx < cleanedBlanks.length)
        )
          ? form.groups
          : null;
      data_json = {
        template,
        blanks: cleanedBlanks,
        distractors: cleanedDistractors,
        ...(validGroups ? { groups: validGroups } : {}),
      };
    }

    const payload = {
      type: form.type,
      content: trimmedContent,
      time_limit: Math.round(numericTime),
      explanation: form.explanation.trim(),
      data_json,
    };

    try {
      await onSave(payload);
    } catch (err) {
      setError(err.message || 'Không thể lưu câu hỏi.');
    }
  };

  const dragPreviewSegments =
    form.type === 'drag_drop' ? parseDragDropTemplate(form.template) : [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      onClick={() => !isSaving && onClose()}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {initialQuestion ? 'Chỉnh sửa câu hỏi' : 'Thêm câu hỏi mới'}
            </h2>
            <p className="text-xs text-slate-500">
              Hỗ trợ đủ 7 dạng: 1 đáp án, Nhiều đáp án, Đúng/Sai nhiều ý, Điền chỗ trống, Nối cặp, Sắp xếp, Kéo thả
            </p>
          </div>
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
            aria-label="Đóng"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
            {error && (
              <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* 6 Question Type Selector */}
            <div>
              <label className="mb-2 block text-sm font-semibold text-slate-800">
                Chọn dạng câu hỏi
              </label>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {TYPE_OPTIONS.map(({ key, label, icon: Icon }) => {
                  const active = form.type === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => handleTypeChange(key)}
                      className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-medium transition ${
                        active
                          ? 'border-indigo-500 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-500'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Content & Time Limit */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
              <div className="sm:col-span-8">
                <label
                  htmlFor="question-content"
                  className="mb-1.5 block text-sm font-semibold text-slate-800"
                >
                  Nội dung / Yêu cầu câu hỏi <span className="text-rose-500">*</span>
                </label>
                <textarea
                  id="question-content"
                  rows={2}
                  value={form.content}
                  onChange={(e) => setForm((prev) => ({ ...prev, content: e.target.value }))}
                  placeholder="Nhập đề bài hoặc hướng dẫn cho câu hỏi..."
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-4">
                <label
                  htmlFor="question-time-limit"
                  className="mb-1.5 flex items-center justify-between gap-1.5 text-sm font-semibold text-slate-800"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="h-4 w-4 text-slate-500" />
                    Thời gian (giây)
                  </span>
                  {form.time_limit !== '' && Number(form.time_limit) === 0 && (
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                      Không giới hạn
                    </span>
                  )}
                </label>
                <input
                  id="question-time-limit"
                  type="number"
                  min={0}
                  max={3600}
                  value={form.time_limit}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      time_limit: e.target.value === '' ? '' : Number(e.target.value),
                    }))
                  }
                  placeholder="0 = Không giới hạn"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
                />
                <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.time_limit !== '' && Number(form.time_limit) === 0}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        time_limit: e.target.checked ? 0 : 30,
                      }))
                    }
                    className="h-3.5 w-3.5 rounded border-slate-300 accent-indigo-600"
                  />
                  <span>Không giới hạn thời gian</span>
                </label>
                <div className="mt-2 flex flex-wrap gap-1">
                  <button
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, time_limit: 0 }))}
                    className={`rounded-lg px-2 py-0.5 text-xs font-medium transition ${
                      Number(form.time_limit) === 0
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    ∞
                  </button>
                  {TIME_PRESETS.map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setForm((prev) => ({ ...prev, time_limit: sec }))}
                      className={`rounded-lg px-2 py-0.5 text-xs font-medium transition ${
                        Number(form.time_limit) === sec
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* TYPE-SPECIFIC BODY: MCQ / CHECKBOX */}
            {(form.type === 'mcq' || form.type === 'checkbox') && (
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <div>
                    <span className="block text-sm font-semibold text-slate-800">
                      Danh sách đáp án <span className="text-rose-500">*</span>
                    </span>
                    <span className="text-xs text-slate-500">
                      {form.type === 'mcq'
                        ? 'Nhấn nút chữ cái để chọn 1 đáp án đúng.'
                        : 'Nhấn các nút chữ cái để chọn tất cả đáp án đúng.'}
                    </span>
                  </div>
                  {form.options.length < 8 && (
                    <button
                      type="button"
                      onClick={handleAddOption}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Thêm đáp án
                    </button>
                  )}
                </div>

                <div className="space-y-2">
                  {form.options.map((optionText, idx) => {
                    const isCorrect = form.correct.includes(idx);
                    return (
                      <div
                        key={idx}
                        className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 transition ${
                          isCorrect
                            ? 'border-emerald-300 bg-emerald-50/50'
                            : 'border-slate-200 bg-white'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleToggleCorrect(idx)}
                          className={`flex h-7 w-7 shrink-0 items-center justify-center border text-xs font-bold transition ${
                            form.type === 'mcq' ? 'rounded-full' : 'rounded-lg'
                          } ${
                            isCorrect
                              ? 'border-emerald-600 bg-emerald-600 text-white'
                              : 'border-slate-300 bg-white text-slate-500 hover:border-indigo-400'
                          }`}
                        >
                          {getOptionLabel(idx)}
                        </button>
                        <input
                          type="text"
                          value={optionText}
                          onChange={(e) => handleOptionChange(idx, e.target.value)}
                          placeholder={`Nhập đáp án ${getOptionLabel(idx)}...`}
                          className="flex-1 bg-transparent py-1 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                        />
                        {isCorrect && (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                            Đúng
                          </span>
                        )}
                        <button
                          type="button"
                          disabled={form.options.length <= 2}
                          onClick={() => handleRemoveOption(idx)}
                          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TYPE-SPECIFIC BODY: FILL BLANK */}
            {form.type === 'fill_blank' && (
              <div className="space-y-3 rounded-2xl border border-teal-200/80 bg-teal-50/30 p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="block text-sm font-semibold text-slate-800">
                      Các đáp án được chấp nhận <span className="text-rose-500">*</span>
                    </span>
                    <span className="text-xs text-slate-500">
                      Người làm chỉ cần nhập khớp 1 trong các đáp án dưới đây sẽ được tính đúng.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddAccepted}
                    className="inline-flex items-center gap-1 rounded-lg bg-teal-100 px-3 py-1.5 text-xs font-semibold text-teal-800 transition hover:bg-teal-200"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Thêm đáp án đồng nghĩa
                  </button>
                </div>

                <div className="space-y-2">
                  {form.accepted_answers.map((ans, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={ans}
                        onChange={(e) => handleAcceptedChange(idx, e.target.value)}
                        placeholder={`Đáp án chấp nhận #${idx + 1}...`}
                        className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={form.accepted_answers.length <= 1}
                        onClick={() => handleRemoveAccepted(idx)}
                        className="rounded-lg p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>

                <label className="inline-flex cursor-pointer items-center gap-2 pt-1 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={Boolean(form.case_sensitive)}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, case_sensitive: e.target.checked }))
                    }
                    className="h-4 w-4 rounded border-slate-300 accent-indigo-600"
                  />
                  <span>Phân biệt chữ HOA / chữ thường (`case_sensitive`)</span>
                </label>
              </div>
            )}

            {/* TYPE-SPECIFIC BODY: MATCH */}
            {form.type === 'match' && (
              <div className="space-y-3 rounded-2xl border border-amber-200/80 bg-amber-50/30 p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="block text-sm font-semibold text-slate-800">
                      Danh sách cặp nối tương ứng <span className="text-rose-500">*</span>
                    </span>
                    <span className="text-xs text-slate-500">
                      Nhập các cặp đúng tương ứng; khi làm bài cột phải sẽ tự động xáo trộn.
                    </span>
                  </div>
                  {form.pairs.length < 8 && (
                    <button
                      type="button"
                      onClick={handleAddPair}
                      className="inline-flex items-center gap-1 rounded-lg bg-amber-100 px-3 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-200"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Thêm cặp
                    </button>
                  )}
                </div>

                <div className="space-y-2">
                  {form.pairs.map((pair, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-[1fr_1fr_auto] items-center gap-2"
                    >
                      <input
                        type="text"
                        value={pair.left}
                        onChange={(e) => handlePairChange(idx, 'left', e.target.value)}
                        placeholder={`Vế trái #${idx + 1}`}
                        className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                      />
                      <input
                        type="text"
                        value={pair.right}
                        onChange={(e) => handlePairChange(idx, 'right', e.target.value)}
                        placeholder={`Vế phải tương ứng #${idx + 1}`}
                        className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={form.pairs.length <= 2}
                        onClick={() => handleRemovePair(idx)}
                        className="rounded-lg p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>

                {/* Optional Match Distractors */}
                <div className="space-y-2 border-t border-amber-200/70 pt-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700">
                      Phương án nhiễu ở cột phải (distractors — tùy chọn):
                    </span>
                    <button
                      type="button"
                      onClick={handleAddMatchDistractor}
                      className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
                    >
                      <Plus className="h-3 w-3" />
                      Thêm phương án nhiễu
                    </button>
                  </div>
                  {form.match_distractors.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {form.match_distractors.map((word, idx) => (
                        <div
                          key={idx}
                          className="flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 py-1"
                        >
                          <input
                            type="text"
                            value={word}
                            onChange={(e) => handleMatchDistractorChange(idx, e.target.value)}
                            placeholder="Phương án nhiễu..."
                            className="w-36 bg-transparent text-xs text-slate-800 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveMatchDistractor(idx)}
                            className="text-slate-400 hover:text-rose-600"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TYPE-SPECIFIC BODY: TRUE / FALSE GROUP */}
            {form.type === 'true_false_group' && (
              <div className="space-y-3 rounded-2xl border border-cyan-200/80 bg-cyan-50/30 p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="block text-sm font-semibold text-slate-800">
                      Nhập Đúng/Sai từng ý (a, b, c...) <span className="text-rose-500">*</span>
                    </span>
                    <span className="text-xs text-slate-500">
                      Nhập từng ý a, b, c, d và chọn đáp án đúng tương ứng (Đúng hoặc Sai). Khi làm bài, mỗi ý có 1 ô nhập bàn phím riêng.
                    </span>
                  </div>
                  {form.statements.length < 10 && (
                    <button
                      type="button"
                      onClick={handleAddStatement}
                      className="inline-flex items-center gap-1 rounded-lg bg-cyan-100 px-3 py-1.5 text-xs font-semibold text-cyan-800 transition hover:bg-cyan-200"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Thêm phát biểu
                    </button>
                  )}
                </div>

                <div className="space-y-2">
                  {form.statements.map((stmt, idx) => (
                    <div
                      key={idx}
                      className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-2.5 sm:flex-row sm:items-center"
                    >
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-cyan-700 text-xs font-bold text-white">
                        {getStatementLetter(idx)}.
                      </span>
                      <input
                        type="text"
                        value={stmt.text}
                        onChange={(e) => handleStatementChange(idx, 'text', e.target.value)}
                        placeholder={`Nội dung ý ${getStatementLetter(idx)}...`}
                        className="flex-1 bg-transparent py-1 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                      />
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleStatementChange(idx, 'answer', true)}
                          className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                            stmt.answer
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          Đúng
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStatementChange(idx, 'answer', false)}
                          className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                            !stmt.answer
                              ? 'bg-rose-600 text-white'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          Sai
                        </button>
                        <button
                          type="button"
                          disabled={form.statements.length <= 1}
                          onClick={() => handleRemoveStatement(idx)}
                          className="ml-1 rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TYPE-SPECIFIC BODY: REORDER */}
            {form.type === 'reorder' && (
              <div className="space-y-3 rounded-2xl border border-rose-200/80 bg-rose-50/30 p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="block text-sm font-semibold text-slate-800">
                      Các mục theo ĐÚNG THỨ TỰ CHUẨN <span className="text-rose-500">*</span>
                    </span>
                    <span className="text-xs text-slate-500">
                      Khi làm bài, hệ thống sẽ xáo trộn để người dùng kéo thả sắp xếp lại.
                    </span>
                  </div>
                  {form.items.length < 10 && (
                    <button
                      type="button"
                      onClick={handleAddReorderItem}
                      className="inline-flex items-center gap-1 rounded-lg bg-rose-100 px-3 py-1.5 text-xs font-semibold text-rose-800 transition hover:bg-rose-200"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Thêm bước
                    </button>
                  )}
                </div>

                <div className="space-y-2">
                  {form.items.map((itemText, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-rose-600 text-xs font-bold text-white">
                        {idx + 1}
                      </span>
                      <input
                        type="text"
                        value={itemText}
                        onChange={(e) => handleReorderItemChange(idx, e.target.value)}
                        placeholder={`Nội dung bước thứ ${idx + 1}...`}
                        className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveReorderItem(idx, -1)}
                        className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 disabled:opacity-30"
                        title="Di chuyển lên"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === form.items.length - 1}
                        onClick={() => handleMoveReorderItem(idx, 1)}
                        className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 disabled:opacity-30"
                        title="Di chuyển xuống"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={form.items.length <= 2}
                        onClick={() => handleRemoveReorderItem(idx)}
                        className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TYPE-SPECIFIC BODY: DRAG & DROP */}
            {form.type === 'drag_drop' && (
              <div className="space-y-4 rounded-2xl border border-indigo-200/80 bg-indigo-50/30 p-4">
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label className="text-sm font-semibold text-slate-800">
                      Câu mẫu chứa ô trống (`{'{{0}}'}`, `{'{{1}}'}`...) <span className="text-rose-500">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={handleAddBlank}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-100 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-200"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Thêm ô trống {`{{${form.blanks.length}}}`}
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={form.template}
                    onChange={(e) => setForm((prev) => ({ ...prev, template: e.target.value }))}
                    placeholder="Ví dụ: Thủ đô của {{0}} là {{1}}."
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                {/* Blanks list */}
                <div className="space-y-2">
                  <span className="block text-xs font-semibold text-slate-700">
                    Đáp án đúng cho từng vị trí trống:
                  </span>
                  {form.blanks.map((blankVal, idx) => {
                    const isInTemplate = form.template.includes(`{{${idx}}}`);
                    return (
                      <div key={idx} className="flex items-center gap-2">
                        <span className="inline-flex h-8 min-w-14 items-center justify-center rounded-lg bg-indigo-600 px-2 font-mono text-xs font-bold text-white">
                          {`{{${idx}}}`}
                        </span>
                        <input
                          type="text"
                          value={blankVal}
                          onChange={(e) => handleBlankChange(idx, e.target.value)}
                          placeholder={`Đáp án đúng cho vị trí {{${idx}}}...`}
                          className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                        />
                        {!isInTemplate && (
                          <button
                            type="button"
                            onClick={() => handleInsertPlaceholder(idx)}
                            className="rounded-lg bg-amber-100 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-200"
                          >
                            Chèn vào câu
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={form.blanks.length <= 1}
                          onClick={() => handleRemoveBlank(idx)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>

                {/* Distractors */}
                <div className="space-y-2 border-t border-indigo-100 pt-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700">
                      Từ gây nhiễu (distractors — tùy chọn):
                    </span>
                    <button
                      type="button"
                      onClick={handleAddDistractor}
                      className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
                    >
                      <Plus className="h-3 w-3" />
                      Thêm từ gây nhiễu
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {form.distractors.map((word, idx) => (
                      <div
                        key={idx}
                        className="flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 py-1"
                      >
                        <input
                          type="text"
                          value={word}
                          onChange={(e) => handleDistractorChange(idx, e.target.value)}
                          placeholder="Từ gây nhiễu..."
                          className="w-32 bg-transparent text-xs text-slate-800 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveDistractor(idx)}
                          className="text-slate-400 hover:text-rose-600"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Live preview */}
                <div className="rounded-xl border border-indigo-200 bg-white px-3.5 py-2.5 text-xs text-slate-700">
                  <span className="mr-1.5 font-semibold text-indigo-700">Xem trước:</span>
                  {dragPreviewSegments.map((seg, i) =>
                    seg.kind === 'text' ? (
                      <span key={i}>{seg.value}</span>
                    ) : (
                      <span
                        key={i}
                        className="mx-1 inline-flex rounded-md bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800"
                      >
                        {form.blanks[seg.index] || `{{${seg.index}}}`}
                      </span>
                    )
                  )}
                </div>
              </div>
            )}

            {/* Explanation */}
            <div>
              <label
                htmlFor="question-explanation"
                className="mb-1.5 block text-sm font-semibold text-slate-800"
              >
                Giải thích đáp án (tùy chọn)
              </label>
              <textarea
                id="question-explanation"
                rows={2}
                value={form.explanation}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, explanation: e.target.value }))
                }
                placeholder="Giải thích lý do đáp án trên đúng..."
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
              />
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-6 py-4">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-50"
            >
              {isSaving
                ? 'Đang lưu...'
                : initialQuestion
                  ? 'Cập nhật câu hỏi'
                  : 'Thêm câu hỏi'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
