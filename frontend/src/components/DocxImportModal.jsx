import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  CheckCircle2,
  FileText,
  Filter,
  Loader2,
  Plus,
  Save,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import {
  getOptionLabel,
  getQuestionTypeMeta,
  getStatementLetter,
  parseDragDropTemplate,
} from '../utils/shuffle';

const TYPE_SELECT_OPTIONS = [
  { value: 'mcq', label: 'Trắc nghiệm 1 đáp án' },
  { value: 'checkbox', label: 'Trắc nghiệm nhiều đáp án' },
  { value: 'fill_blank', label: 'Điền đáp án từ bàn phím (1 ô)' },
  { value: 'true_false_group', label: 'Nhập Đúng/Sai từng ý (a, b, c...)' },
  { value: 'match', label: 'Nối cặp tương ứng' },
  { value: 'reorder', label: 'Sắp xếp thứ tự' },
  { value: 'drag_drop', label: 'Kéo thả vào chỗ trống' },
];

const DETECTION_LABELS = {
  format: { text: 'Định dạng Word', cls: 'bg-emerald-50 text-emerald-700' },
  asterisk: { text: 'Dấu *', cls: 'bg-sky-50 text-sky-700' },
  answer_key: { text: 'Dòng Đáp án', cls: 'bg-violet-50 text-violet-700' },
  true_false: { text: 'Nhập Đúng/Sai từng ý', cls: 'bg-cyan-50 text-cyan-700' },
  table_drag_drop: { text: 'Bảng kéo thả', cls: 'bg-indigo-50 text-indigo-700' },
  table_match: { text: 'Bảng ghép cặp', cls: 'bg-amber-50 text-amber-700' },
  fill_blank_key: { text: 'Nhập đáp án (Đáp án:)', cls: 'bg-teal-50 text-teal-700' },
  fill_blank_format: { text: 'Nhập đáp án (Định dạng)', cls: 'bg-teal-50 text-teal-700' },
  manual: { text: 'Đã chuyển đổi thủ công', cls: 'bg-slate-100 text-slate-600' },
  none: { text: 'Cần kiểm tra đáp án', cls: 'bg-amber-100 text-amber-800' },
};

function stripExtension(filename = '') {
  return filename.replace(/\.docx$/i, '').replace(/[_-]+/g, ' ').trim();
}

function checkNeedsReview(q) {
  const data = q.data_json || {};
  if (q.type === 'mcq') {
    const opts = data.options || [];
    const correct = data.correct || [];
    return opts.length < 2 || opts.some((o) => !String(o || '').trim()) || correct.length !== 1;
  }
  if (q.type === 'checkbox') {
    const opts = data.options || [];
    const correct = data.correct || [];
    return opts.length < 2 || opts.some((o) => !String(o || '').trim()) || correct.length === 0;
  }
  if (q.type === 'fill_blank') {
    const accepted = data.accepted_answers || [];
    return accepted.filter((a) => String(a || '').trim()).length === 0;
  }
  if (q.type === 'true_false_group') {
    const stmts = data.statements || [];
    return (
      stmts.length === 0 ||
      stmts.some((s) => !String(s.text || '').trim() || typeof s.answer !== 'boolean')
    );
  }
  if (q.type === 'match') {
    const pairs = data.pairs || [];
    return (
      pairs.length < 2 ||
      pairs.some((p) => !String(p.left || '').trim() || !String(p.right || '').trim())
    );
  }
  if (q.type === 'reorder') {
    const items = data.items || [];
    return items.length < 2 || items.some((i) => !String(i || '').trim());
  }
  if (q.type === 'drag_drop') {
    const template = String(data.template || '').trim();
    const blanks = data.blanks || [];
    if (!template || blanks.length === 0 || blanks.some((b) => !String(b || '').trim())) {
      return true;
    }
    for (let i = 0; i < blanks.length; i += 1) {
      if (!template.includes(`{{${i}}}`)) {
        return true;
      }
    }
    return false;
  }
  return Boolean(q.needs_review);
}

/**
 * Smart data conversion when user switches a question's type in Preview.
 * Always preserves question.content, explanation, and time_limit.
 */
function convertQuestionData(question, nextType) {
  const prevType = question.type || 'mcq';
  const prev = question.data_json || {};

  if (prevType === nextType) return prev;

  // Same family: mcq <-> checkbox
  if (
    (prevType === 'mcq' || prevType === 'checkbox') &&
    (nextType === 'mcq' || nextType === 'checkbox')
  ) {
    const options = Array.isArray(prev.options) && prev.options.length >= 2
      ? [...prev.options]
      : ['', '', '', ''];
    let correct = Array.isArray(prev.correct) ? [...prev.correct] : [];
    if (nextType === 'mcq' && correct.length > 1) {
      correct = [correct[0]];
    }
    return { options, correct };
  }

  // Extract reusable text pools from source format
  let allTexts = [];
  let correctTexts = [];

  if (prevType === 'mcq' || prevType === 'checkbox') {
    const opts = Array.isArray(prev.options) ? prev.options : [];
    const corrSet = new Set(Array.isArray(prev.correct) ? prev.correct : []);
    allTexts = opts.map((o) => String(o || '').trim()).filter(Boolean);
    correctTexts = opts
      .filter((_, idx) => corrSet.has(idx))
      .map((o) => String(o || '').trim())
      .filter(Boolean);
  } else if (prevType === 'fill_blank') {
    const accepted = (prev.accepted_answers || [])
      .map((a) => String(a || '').trim())
      .filter(Boolean);
    allTexts = accepted;
    correctTexts = accepted;
  } else if (prevType === 'true_false_group') {
    const stmts = Array.isArray(prev.statements) ? prev.statements : [];
    allTexts = stmts.map((s) => String(s.text || '').trim()).filter(Boolean);
    correctTexts = stmts
      .filter((s) => s.answer === true)
      .map((s) => String(s.text || '').trim())
      .filter(Boolean);
  } else if (prevType === 'reorder') {
    allTexts = (prev.items || []).map((i) => String(i || '').trim()).filter(Boolean);
    correctTexts = allTexts;
  } else if (prevType === 'match') {
    const pairs = Array.isArray(prev.pairs) ? prev.pairs : [];
    allTexts = pairs.map((p) => String(p.left || '').trim()).filter(Boolean);
    correctTexts = pairs.map((p) => String(p.right || '').trim()).filter(Boolean);
  } else if (prevType === 'drag_drop') {
    const blanks = (prev.blanks || []).map((b) => String(b || '').trim()).filter(Boolean);
    const dists = (prev.distractors || []).map((d) => String(d || '').trim()).filter(Boolean);
    allTexts = [...blanks, ...dists];
    correctTexts = blanks;
  }

  // Build target structure
  if (nextType === 'fill_blank') {
    return {
      accepted_answers: correctTexts.length > 0 ? [...correctTexts] : [''],
      case_sensitive: false,
    };
  }

  if (nextType === 'mcq' || nextType === 'checkbox') {
    if (prevType === 'fill_blank') {
      const baseCorrect = correctTexts.length > 0 ? correctTexts : [''];
      const usedCorrect = nextType === 'mcq' ? [baseCorrect[0]] : baseCorrect;
      const options = [...usedCorrect];
      while (options.length < 4) {
        options.push('');
      }
      const correctIndices = usedCorrect
        .map((val, idx) => (val ? idx : -1))
        .filter((idx) => idx !== -1);
      return {
        options,
        correct: correctIndices,
      };
    }

    const options = allTexts.length >= 2 ? [...allTexts] : [...allTexts];
    while (options.length < 4) {
      options.push('');
    }
    let correctIndices = [];
    if (prevType === 'true_false_group') {
      const stmts = prev.statements || [];
      correctIndices = stmts
        .map((s, idx) => (s.answer === true ? idx : -1))
        .filter((idx) => idx !== -1 && idx < options.length);
      if (nextType === 'mcq' && correctIndices.length > 1) {
        correctIndices = [correctIndices[0]];
      }
    }
    return { options, correct: correctIndices };
  }

  if (nextType === 'true_false_group') {
    if (prevType === 'mcq' || prevType === 'checkbox') {
      const opts = (prev.options || []).map((o) => String(o || '').trim()).filter(Boolean);
      const corrSet = new Set(Array.isArray(prev.correct) ? prev.correct : []);
      if (opts.length > 0) {
        return {
          statements: opts.map((text, idx) => ({
            text,
            answer: corrSet.size > 0 ? corrSet.has(idx) : null,
          })),
        };
      }
    }
    if (allTexts.length > 0) {
      return {
        statements: allTexts.map((text) => ({ text, answer: true })),
      };
    }
    return {
      statements: [
        { text: '', answer: true },
        { text: '', answer: false },
      ],
    };
  }

  if (nextType === 'reorder') {
    if (allTexts.length >= 2) {
      return { items: [...allTexts] };
    }
    return { items: ['', '', ''] };
  }

  if (nextType === 'match') {
    if (allTexts.length >= 2) {
      return {
        pairs: allTexts.slice(0, 6).map((left) => ({ left, right: '' })),
        distractors: [],
      };
    }
    return {
      pairs: [
        { left: '', right: '' },
        { left: '', right: '' },
      ],
      distractors: [],
    };
  }

  if (nextType === 'drag_drop') {
    const corrSet = new Set(correctTexts.map((t) => t.toLowerCase()));
    const blanks = correctTexts.length > 0 ? correctTexts.slice(0, 4) : [''];
    const distractors = allTexts.filter((t) => !corrSet.has(t.toLowerCase()));
    let template = String(question.content || '').trim();
    if (!template.includes('{{0}}')) {
      const placeholders = blanks.map((_, idx) => `{{${idx}}}`).join(', ');
      template = template
        ? `${template} ${placeholders}`
        : `Hoàn thành nội dung với ${placeholders}.`;
    }
    return {
      template,
      blanks,
      distractors,
    };
  }

  return prev;
}

function normalizeParsedQuestion(q, idx) {
  const type = q.type || 'mcq';
  const raw = q.data_json || {};
  let data_json = { ...raw };

  if (type === 'mcq' || type === 'checkbox') {
    data_json = {
      options: Array.isArray(raw.options) ? [...raw.options] : ['', '', '', ''],
      correct: Array.isArray(raw.correct) ? [...raw.correct] : [],
    };
  } else if (type === 'true_false_group') {
    data_json = {
      statements: Array.isArray(raw.statements)
        ? raw.statements.map((s) => ({
            text: s.text || '',
            answer: typeof s.answer === 'boolean' ? s.answer : null,
          }))
        : [],
    };
  } else if (type === 'drag_drop') {
    data_json = {
      template: raw.template || '',
      blanks: Array.isArray(raw.blanks) ? [...raw.blanks] : [''],
      distractors: Array.isArray(raw.distractors) ? [...raw.distractors] : [],
      ...(Array.isArray(raw.groups) && raw.groups.length > 0
        ? { groups: raw.groups.map((g) => (Array.isArray(g) ? [...g] : [])) }
        : {}),
    };
  } else if (type === 'match') {
    data_json = {
      pairs: Array.isArray(raw.pairs)
        ? raw.pairs.map((p) => ({ left: p.left || '', right: p.right || '' }))
        : [
            { left: '', right: '' },
            { left: '', right: '' },
          ],
      distractors: Array.isArray(raw.distractors) ? [...raw.distractors] : [],
    };
  } else if (type === 'reorder') {
    data_json = {
      items: Array.isArray(raw.items) && raw.items.length >= 2 ? [...raw.items] : ['', '', ''],
    };
  } else if (type === 'fill_blank') {
    data_json = {
      accepted_answers: Array.isArray(raw.accepted_answers)
        ? [...raw.accepted_answers]
        : [''],
      case_sensitive: Boolean(raw.case_sensitive),
    };
  }

  const normalized = {
    ...q,
    type,
    _localId: `docx-q-${Date.now()}-${idx}`,
    time_limit: q.time_limit ?? 0,
    explanation: q.explanation || '',
    data_json,
  };
  normalized.needs_review = checkNeedsReview(normalized);
  return normalized;
}

export default function DocxImportModal({
  isOpen,
  mode = 'create', // 'create' | 'append'
  quizId = null,
  quizTitle = '',
  onSuccess,
  onClose,
}) {
  const fileInputRef = useRef(null);
  const isSavingRef = useRef(false);
  const isAutoDescriptionRef = useRef(true);

  const [step, setStep] = useState('upload');
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [error, setError] = useState('');

  const [fileSummaries, setFileSummaries] = useState([]);
  const [questions, setQuestions] = useState([]);
  const [onlyNeedsReview, setOnlyNeedsReview] = useState(false);
  const [newQuizTitle, setNewQuizTitle] = useState('');
  const [newQuizDescription, setNewQuizDescription] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setStep('upload');
      setSelectedFiles([]);
      setIsDragging(false);
      setIsParsing(false);
      setError('');
      setFileSummaries([]);
      setQuestions([]);
      setOnlyNeedsReview(false);
      setNewQuizTitle('');
      setNewQuizDescription('');
      setIsSaving(false);
      isSavingRef.current = false;
      isAutoDescriptionRef.current = true;
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !isParsing && !isSaving) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isParsing, isSaving, onClose]);

  const addFiles = (fileList) => {
    const incoming = Array.from(fileList || []);
    if (incoming.length === 0) return;

    const invalid = incoming.filter((f) => !f.name.toLowerCase().endsWith('.docx'));
    if (invalid.length > 0) {
      setError(
        `Chỉ hỗ trợ file Word định dạng .docx (đã bỏ qua: ${invalid
          .map((f) => f.name)
          .join(', ')}).`
      );
    } else {
      setError('');
    }

    const validDocx = incoming.filter((f) => f.name.toLowerCase().endsWith('.docx'));
    if (validDocx.length === 0) return;

    setSelectedFiles((prev) => {
      const existingKeys = new Set(prev.map((f) => `${f.name}-${f.size}`));
      const deduped = validDocx.filter((f) => !existingKeys.has(`${f.name}-${f.size}`));
      return [...prev, ...deduped];
    });
  };

  const handleRemoveFile = (index) => {
    setSelectedFiles((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    addFiles(e.dataTransfer?.files);
  };

  const handleParseFiles = async () => {
    if (selectedFiles.length === 0) {
      setError('Vui lòng chọn ít nhất một file Word (.docx).');
      return;
    }

    setError('');
    setIsParsing(true);
    try {
      const result = await api.previewDocxImport(selectedFiles);
      const indexed = (result.questions || [])
        .filter((q) => String(q?.content || '').trim().length > 0)
        .map((q, idx) => normalizeParsedQuestion(q, idx));

      setQuestions(indexed);
      setFileSummaries(result.file_summaries || []);
      setOnlyNeedsReview(false);

      if (mode === 'create') {
        const defaultName =
          selectedFiles.length === 1
            ? stripExtension(selectedFiles[0].name)
            : `${stripExtension(selectedFiles[0].name)} (+${selectedFiles.length - 1} file)`;
        setNewQuizTitle(defaultName || 'Bộ đề nhập từ Word');
        isAutoDescriptionRef.current = true;
        setNewQuizDescription(
          `Nhập trực tiếp từ ${selectedFiles.length} file Word (${indexed.length} câu hỏi).`
        );
      }
      setStep('preview');
    } catch (err) {
      setError(err.message || 'Không thể phân tích file Word.');
    } finally {
      setIsParsing(false);
    }
  };

  // Generic inline updater (auto-recomputes needs_review on every edit)
  const updateQuestion = (localId, updater) => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q._localId !== localId) return q;
        const updated = updater(q);
        return {
          ...updated,
          needs_review: checkNeedsReview(updated),
        };
      })
    );
  };

  // Smart 7-type switcher
  const handleChangeQuestionType = (localId, nextType) => {
    updateQuestion(localId, (q) => {
      if (q.type === nextType) return q;
      const convertedData = convertQuestionData(q, nextType);
      return {
        ...q,
        type: nextType,
        data_json: convertedData,
        detection_method: 'manual',
      };
    });
  };

  // --- MCQ / Checkbox handlers ---
  const handleToggleCorrectOption = (localId, optIndex) => {
    updateQuestion(localId, (q) => {
      const curCorrect = q.data_json.correct || [];
      if (q.type === 'mcq') {
        const nextCorrect =
          curCorrect.length === 1 && curCorrect[0] === optIndex ? [] : [optIndex];
        return { ...q, data_json: { ...q.data_json, correct: nextCorrect } };
      }
      const exists = curCorrect.includes(optIndex);
      const nextCorrect = exists
        ? curCorrect.filter((i) => i !== optIndex)
        : [...curCorrect, optIndex].sort((a, b) => a - b);
      return { ...q, data_json: { ...q.data_json, correct: nextCorrect } };
    });
  };

  const handleOptionTextChange = (localId, optIndex, value) => {
    updateQuestion(localId, (q) => {
      const nextOptions = [...(q.data_json.options || [])];
      nextOptions[optIndex] = value;
      return { ...q, data_json: { ...q.data_json, options: nextOptions } };
    });
  };

  const handleAddOption = (localId) => {
    updateQuestion(localId, (q) => {
      if ((q.data_json.options || []).length >= 8) return q;
      return {
        ...q,
        data_json: { ...q.data_json, options: [...(q.data_json.options || []), ''] },
      };
    });
  };

  const handleRemoveOption = (localId, optIndex) => {
    updateQuestion(localId, (q) => {
      if ((q.data_json.options || []).length <= 2) return q;
      const nextOptions = q.data_json.options.filter((_, idx) => idx !== optIndex);
      const nextCorrect = (q.data_json.correct || [])
        .filter((idx) => idx !== optIndex)
        .map((idx) => (idx > optIndex ? idx - 1 : idx));
      return { ...q, data_json: { options: nextOptions, correct: nextCorrect } };
    });
  };

  // --- True / False Group handlers ---
  const handleStatementChange = (localId, stmtIdx, field, val) => {
    updateQuestion(localId, (q) => ({
      ...q,
      data_json: {
        statements: (q.data_json.statements || []).map((s, i) =>
          i === stmtIdx ? { ...s, [field]: val } : s
        ),
      },
    }));
  };

  const handleAddStatement = (localId) => {
    updateQuestion(localId, (q) => ({
      ...q,
      data_json: {
        statements: [...(q.data_json.statements || []), { text: '', answer: true }],
      },
    }));
  };

  const handleRemoveStatement = (localId, stmtIdx) => {
    updateQuestion(localId, (q) => {
      if ((q.data_json.statements || []).length <= 1) return q;
      return {
        ...q,
        data_json: {
          statements: q.data_json.statements.filter((_, i) => i !== stmtIdx),
        },
      };
    });
  };

  // --- Reorder handlers ---
  const handleReorderItemChange = (localId, itemIdx, value) => {
    updateQuestion(localId, (q) => {
      const next = [...(q.data_json.items || [])];
      next[itemIdx] = value;
      return { ...q, data_json: { items: next } };
    });
  };

  const handleMoveReorderItem = (localId, itemIdx, delta) => {
    updateQuestion(localId, (q) => {
      const items = [...(q.data_json.items || [])];
      const target = itemIdx + delta;
      if (target < 0 || target >= items.length) return q;
      [items[itemIdx], items[target]] = [items[target], items[itemIdx]];
      return { ...q, data_json: { items } };
    });
  };

  const handleAddReorderItem = (localId) => {
    updateQuestion(localId, (q) => {
      if ((q.data_json.items || []).length >= 10) return q;
      return { ...q, data_json: { items: [...(q.data_json.items || []), ''] } };
    });
  };

  const handleRemoveReorderItem = (localId, itemIdx) => {
    updateQuestion(localId, (q) => {
      if ((q.data_json.items || []).length <= 2) return q;
      return {
        ...q,
        data_json: { items: q.data_json.items.filter((_, i) => i !== itemIdx) },
      };
    });
  };

  // --- Drag & Drop handlers ---
  const handleDragDropTemplateChange = (localId, value) => {
    updateQuestion(localId, (q) => ({
      ...q,
      data_json: { ...q.data_json, template: value },
    }));
  };

  const handleDragDropBlankChange = (localId, blankIdx, value) => {
    updateQuestion(localId, (q) => {
      const nextBlanks = [...(q.data_json.blanks || [])];
      nextBlanks[blankIdx] = value;
      return { ...q, data_json: { ...q.data_json, blanks: nextBlanks } };
    });
  };

  const handleAddDragDropBlank = (localId) => {
    updateQuestion(localId, (q) => {
      const curBlanks = q.data_json.blanks || [];
      const nextIdx = curBlanks.length;
      const token = `{{${nextIdx}}}`;
      const curTemplate = String(q.data_json.template || '');
      const nextTemplate = curTemplate.includes(token)
        ? curTemplate
        : `${curTemplate.trim()} ${token}`.trim();
      return {
        ...q,
        data_json: {
          ...q.data_json,
          template: nextTemplate,
          blanks: [...curBlanks, ''],
        },
      };
    });
  };

  const handleInsertPlaceholder = (localId, blankIdx) => {
    updateQuestion(localId, (q) => {
      const token = `{{${blankIdx}}}`;
      const curTemplate = String(q.data_json.template || '');
      if (curTemplate.includes(token)) return q;
      return {
        ...q,
        data_json: {
          ...q.data_json,
          template: `${curTemplate}${curTemplate.endsWith(' ') || !curTemplate ? '' : ' '}${token}`,
        },
      };
    });
  };

  const handleRemoveDragDropBlank = (localId, idxToRemove) => {
    updateQuestion(localId, (q) => {
      const curBlanks = q.data_json.blanks || [];
      if (curBlanks.length <= 1) return q;
      const nextBlanks = curBlanks.filter((_, i) => i !== idxToRemove);
      let updatedTemplate = String(q.data_json.template || '').replaceAll(
        `{{${idxToRemove}}}`,
        ''
      );
      for (let i = idxToRemove + 1; i < curBlanks.length; i += 1) {
        updatedTemplate = updatedTemplate.replaceAll(`{{${i}}}`, `{{${i - 1}}}`);
      }
      const nextGroups = Array.isArray(q.data_json.groups)
        ? q.data_json.groups
            .map((grp) =>
              grp
                .filter((i) => i !== idxToRemove)
                .map((i) => (i > idxToRemove ? i - 1 : i))
            )
            .filter((grp) => grp.length > 0)
        : null;
      return {
        ...q,
        data_json: {
          ...q.data_json,
          template: updatedTemplate.replace(/\s{2,}/g, ' ').trim(),
          blanks: nextBlanks,
          ...(nextGroups && nextGroups.length > 0 ? { groups: nextGroups } : { groups: undefined }),
        },
      };
    });
  };

  // --- Match pairs handlers ---
  const handleMatchPairChange = (localId, pairIdx, side, value) => {
    updateQuestion(localId, (q) => ({
      ...q,
      data_json: {
        ...q.data_json,
        pairs: (q.data_json.pairs || []).map((p, i) =>
          i === pairIdx ? { ...p, [side]: value } : p
        ),
      },
    }));
  };

  const handleAddMatchPair = (localId) => {
    updateQuestion(localId, (q) => ({
      ...q,
      data_json: {
        ...q.data_json,
        pairs: [...(q.data_json.pairs || []), { left: '', right: '' }],
      },
    }));
  };

  const handleRemoveMatchPair = (localId, pairIdx) => {
    updateQuestion(localId, (q) => {
      if ((q.data_json.pairs || []).length <= 2) return q;
      return {
        ...q,
        data_json: {
          ...q.data_json,
          pairs: q.data_json.pairs.filter((_, i) => i !== pairIdx),
        },
      };
    });
  };

  // --- Shared Distractors handlers (drag_drop & match) ---
  const handleAddDistractor = (localId) => {
    updateQuestion(localId, (q) => ({
      ...q,
      data_json: {
        ...q.data_json,
        distractors: [...(q.data_json.distractors || []), ''],
      },
    }));
  };

  const handleDistractorChange = (localId, distIdx, value) => {
    updateQuestion(localId, (q) => {
      const next = [...(q.data_json.distractors || [])];
      next[distIdx] = value;
      return { ...q, data_json: { ...q.data_json, distractors: next } };
    });
  };

  const handleRemoveDistractor = (localId, distIdx) => {
    updateQuestion(localId, (q) => ({
      ...q,
      data_json: {
        ...q.data_json,
        distractors: (q.data_json.distractors || []).filter((_, i) => i !== distIdx),
      },
    }));
  };

  // --- Fill Blank handlers ---
  const handleFillBlankAnswerChange = (localId, ansIdx, value) => {
    updateQuestion(localId, (q) => {
      const next = [...(q.data_json.accepted_answers || [])];
      next[ansIdx] = value;
      return { ...q, data_json: { ...q.data_json, accepted_answers: next } };
    });
  };

  const handleAddFillBlankAnswer = (localId) => {
    updateQuestion(localId, (q) => ({
      ...q,
      data_json: {
        ...q.data_json,
        accepted_answers: [...(q.data_json.accepted_answers || []), ''],
      },
    }));
  };

  const handleRemoveFillBlankAnswer = (localId, ansIdx) => {
    updateQuestion(localId, (q) => {
      const cur = q.data_json.accepted_answers || [];
      if (cur.length <= 1) return q;
      return {
        ...q,
        data_json: {
          ...q.data_json,
          accepted_answers: cur.filter((_, i) => i !== ansIdx),
        },
      };
    });
  };

  const handleToggleCaseSensitive = (localId, checked) => {
    updateQuestion(localId, (q) => ({
      ...q,
      data_json: { ...q.data_json, case_sensitive: checked },
    }));
  };

  const handleDeleteQuestion = (localId) => {
    setQuestions((prev) => {
      const next = prev.filter((q) => q._localId !== localId);
      if (mode === 'create' && isAutoDescriptionRef.current) {
        setNewQuizDescription(
          `Nhập trực tiếp từ ${selectedFiles.length} file Word (${next.length} câu hỏi).`
        );
      }
      return next;
    });
  };

  const unresolvedCount = useMemo(
    () => questions.filter((q) => checkNeedsReview(q)).length,
    [questions]
  );

  const visibleQuestions = useMemo(() => {
    return questions
      .map((q, idx) => ({ ...q, _orderNum: idx + 1 }))
      .filter((q) => (!onlyNeedsReview ? true : checkNeedsReview(q)));
  }, [questions, onlyNeedsReview]);

  const handleSaveImported = async () => {
    if (isSavingRef.current) return;
    setError('');

    if (questions.length === 0) {
      setError('Không còn câu hỏi nào để lưu.');
      return;
    }

    if (mode === 'create' && !newQuizTitle.trim()) {
      setError('Vui lòng nhập tên bộ đề mới.');
      return;
    }

    if (unresolvedCount > 0) {
      setError(
        `Vẫn còn ${unresolvedCount} câu chưa hoàn thiện đáp án. Hãy bật bộ lọc "Chỉ xem câu chưa có đáp án" để bổ sung hoặc xóa câu lỗi.`
      );
      setOnlyNeedsReview(true);
      return;
    }

    const formattedQuestions = [];
    for (let i = 0; i < questions.length; i += 1) {
      const q = questions[i];
      const num = i + 1;
      if (!q.content.trim()) {
        setError(`Câu ${num}: Nội dung câu hỏi không được để trống.`);
        return;
      }

      if (q.type === 'mcq' || q.type === 'checkbox') {
        const opts = (q.data_json.options || []).map((opt) => String(opt || '').trim());
        if (opts.length < 2 || opts.some((opt) => !opt)) {
          setError(`Câu ${num}: Cần tối thiểu 2 phương án trả lời và không được để trống.`);
          return;
        }
        const correct = [...new Set(q.data_json.correct || [])].sort((a, b) => a - b);
        if (q.type === 'mcq' && correct.length !== 1) {
          setError(`Câu ${num}: Câu 1 đáp án phải chọn đúng 1 đáp án đúng.`);
          return;
        }
        if (correct.length === 0) {
          setError(`Câu ${num}: Vui lòng chọn ít nhất 1 đáp án đúng.`);
          return;
        }
        formattedQuestions.push({
          type: q.type === 'checkbox' || correct.length > 1 ? 'checkbox' : 'mcq',
          content: q.content.trim(),
          time_limit: Number(q.time_limit) || 0,
          explanation: (q.explanation || '').trim(),
          data_json: { options: opts, correct },
        });
      } else if (q.type === 'true_false_group') {
        const stmts = q.data_json.statements || [];
        if (
          stmts.length === 0 ||
          stmts.some((s) => !String(s.text || '').trim() || typeof s.answer !== 'boolean')
        ) {
          setError(`Câu ${num}: Tất cả phát biểu Đúng/Sai phải có nội dung và chọn Đúng/Sai.`);
          return;
        }
        formattedQuestions.push({
          type: 'true_false_group',
          content: q.content.trim(),
          time_limit: Number(q.time_limit) || 0,
          explanation: (q.explanation || '').trim(),
          data_json: {
            statements: stmts.map((s) => ({
              text: s.text.trim(),
              answer: Boolean(s.answer),
            })),
          },
        });
      } else if (q.type === 'reorder') {
        const items = (q.data_json.items || []).map((it) => String(it || '').trim());
        if (items.length < 2 || items.some((it) => !it)) {
          setError(`Câu ${num}: Câu sắp xếp cần tối thiểu 2 bước và không có bước trống.`);
          return;
        }
        formattedQuestions.push({
          type: 'reorder',
          content: q.content.trim(),
          time_limit: Number(q.time_limit) || 0,
          explanation: (q.explanation || '').trim(),
          data_json: { items },
        });
      } else if (q.type === 'drag_drop') {
        const template = String(q.data_json.template || '').trim();
        const blanks = (q.data_json.blanks || []).map((b) => String(b || '').trim());
        const distractors = (q.data_json.distractors || [])
          .map((d) => String(d || '').trim())
          .filter(Boolean);
        if (!template || blanks.length === 0 || blanks.some((b) => !b)) {
          setError(`Câu ${num}: Vui lòng điền đủ câu mẫu và đáp án cho từng ô trống.`);
          return;
        }
        for (let bIdx = 0; bIdx < blanks.length; bIdx += 1) {
          if (!template.includes(`{{${bIdx}}}`)) {
            setError(`Câu ${num}: Câu mẫu đang thiếu vị trí {{${bIdx}}}.`);
            return;
          }
        }
        const curGroups = Array.isArray(q.data_json.groups) ? q.data_json.groups : null;
        const validGroups =
          curGroups &&
          curGroups.length > 0 &&
          curGroups.every(
            (grp) =>
              Array.isArray(grp) &&
              grp.length > 0 &&
              grp.every((idx) => Number.isInteger(idx) && idx >= 0 && idx < blanks.length)
          )
            ? curGroups
            : null;
        formattedQuestions.push({
          type: 'drag_drop',
          content: q.content.trim(),
          time_limit: Number(q.time_limit) || 0,
          explanation: (q.explanation || '').trim(),
          data_json: {
            template,
            blanks,
            distractors,
            ...(validGroups ? { groups: validGroups } : {}),
          },
        });
      } else if (q.type === 'match') {
        const pairs = (q.data_json.pairs || []).map((p) => ({
          left: String(p.left || '').trim(),
          right: String(p.right || '').trim(),
        }));
        const distractors = (q.data_json.distractors || [])
          .map((d) => String(d || '').trim())
          .filter(Boolean);
        if (pairs.length < 2 || pairs.some((p) => !p.left || !p.right)) {
          setError(`Câu ${num}: Cần tối thiểu 2 cặp nối có đủ vế trái và vế phải.`);
          return;
        }
        formattedQuestions.push({
          type: 'match',
          content: q.content.trim(),
          time_limit: Number(q.time_limit) || 0,
          explanation: (q.explanation || '').trim(),
          data_json: {
            pairs,
            ...(distractors.length > 0 ? { distractors } : {}),
          },
        });
      } else if (q.type === 'fill_blank') {
        const accepted = (q.data_json.accepted_answers || [])
          .map((a) => String(a || '').trim())
          .filter(Boolean);
        if (accepted.length === 0) {
          setError(`Câu ${num}: Vui lòng nhập ít nhất 1 đáp án chấp nhận.`);
          return;
        }
        formattedQuestions.push({
          type: 'fill_blank',
          content: q.content.trim(),
          time_limit: Number(q.time_limit) || 0,
          explanation: (q.explanation || '').trim(),
          data_json: {
            accepted_answers: accepted,
            case_sensitive: Boolean(q.data_json.case_sensitive),
          },
        });
      }
    }

    isSavingRef.current = true;
    setIsSaving(true);
    try {
      const syncedDescription =
        mode === 'create' && isAutoDescriptionRef.current
          ? `Nhập trực tiếp từ ${selectedFiles.length} file Word (${formattedQuestions.length} câu hỏi).`
          : newQuizDescription.trim();

      const payload = {
        ...(mode === 'append'
          ? { quiz_id: Number(quizId) }
          : {
              title: newQuizTitle.trim(),
              description: syncedDescription,
              settings_json: {
                shuffle_questions: false,
                shuffle_options: false,
                show_answer_mode: 'instant',
              },
            }),
        questions: formattedQuestions,
      };

      const saved = await api.saveDocxImport(payload);
      onSuccess(saved);
    } catch (err) {
      setError(err.message || 'Không thể lưu bộ đề từ file Word.');
    } finally {
      isSavingRef.current = false;
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs"
      onClick={() => !isParsing && !isSaving && onClose()}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Import đề trực tiếp từ Word (.docx)
              </h2>
              <p className="text-xs text-slate-500">
                {mode === 'append'
                  ? `Thêm trực tiếp vào bộ đề: "${quizTitle}"`
                  : 'Hỗ trợ chuyển đổi & chỉnh sửa đầy đủ cả 7 định dạng câu hỏi ngay tại màn hình Preview'}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isParsing || isSaving}
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50"
            aria-label="Đóng"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* STEP 1: UPLOAD */}
        {step === 'upload' && (
          <>
            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-6">
              {error && (
                <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept=".docx"
                multiple
                onChange={(e) => {
                  addFiles(e.target.files);
                  e.target.value = '';
                }}
                className="hidden"
              />

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition ${
                  isDragging
                    ? 'border-indigo-500 bg-indigo-50/70'
                    : 'border-slate-300 bg-slate-50/70 hover:border-indigo-400 hover:bg-indigo-50/40'
                }`}
              >
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-blue-600 shadow-xs ring-1 ring-slate-200">
                  <UploadCloud className="h-6 w-6" />
                </div>
                <p className="mt-3 text-base font-bold text-slate-900">
                  Kéo thả hoặc nhấn để chọn một hoặc nhiều file Word (.docx)
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Bóc tách tự động cả đoạn văn và bảng Word theo đúng thứ tự xuất hiện
                </p>
              </div>

              {selectedFiles.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-800">
                      Đã chọn {selectedFiles.length} file (.docx)
                    </span>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Thêm file khác
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {selectedFiles.map((file, idx) => (
                      <div
                        key={`${file.name}-${file.size}`}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <FileText className="h-4 w-4 shrink-0 text-blue-600" />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-slate-900">
                              {file.name}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {(file.size / 1024).toFixed(1)} KB
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveFile(idx)}
                          className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs leading-relaxed text-slate-600">
                <p className="font-bold text-slate-800">
                  Các dạng câu hỏi tự động nhận diện từ Word (.docx):
                </p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4">
                  <li>
                    <strong>Trắc nghiệm 1 / Nhiều đáp án (`A. B. C. D.`):</strong> Tự nhận đáp án qua In đậm, Gạch chân, Tô màu chữ, Highlight vàng (kèm chống nhận nhầm), dấu <code>*A.</code>, dòng <code>Đáp án:</code>.
                  </li>
                  <li>
                    <strong>Đúng / Sai nhiều phát biểu:</strong> Các dòng <code>1.</code>, <code>2.</code>, <code>3.</code>, <code>4.</code> kèm dòng <code>Đúng</code> hoặc <code>Sai</code> ngay bên dưới.
                  </li>
                  <li>
                    <strong>Kéo thả vào chỗ trống:</strong> Đề chứa <code>___(1)___</code>, <code>___(2)___</code> kèm bảng 2 hàng đáp án và dòng phương án nhiễu.
                  </li>
                  <li>
                    <strong>Ghép cặp tương ứng:</strong> Đề ghép / kéo thả kèm bảng 2 hàng (hàng 1 vế gốc, hàng 2 đáp án ghép đúng) và phương án nhiễu tùy chọn.
                  </li>
                  <li>
                    <strong>Nhập đáp án từ bàn phím (`fill_blank`):</strong> Câu không có <code>A. B. C. D.</code> kèm dòng <code>Đáp án:</code> / <code>Trả lời:</code> (tách bằng <code>/</code> hoặc <code>;</code>) hoặc đoạn đáp án tô màu đỏ / highlight ngay dưới đề.
                  </li>
                </ul>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-6 py-4">
              <button
                type="button"
                disabled={isParsing}
                onClick={onClose}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={isParsing || selectedFiles.length === 0}
                onClick={handleParseFiles}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-50"
              >
                {isParsing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Đang đọc & bóc tách file Word...
                  </>
                ) : (
                  <>
                    <FileText className="h-4 w-4" />
                    Phân tích {selectedFiles.length > 0 ? `(${selectedFiles.length} file)` : 'file Word'}
                  </>
                )}
              </button>
            </div>
          </>
        )}

        {/* STEP 2: PREVIEW & FULL 7-TYPE INLINE EDITING */}
        {step === 'preview' && (
          <>
            <div className="space-y-3 border-b border-slate-200 bg-slate-50/80 px-6 py-4">
              {error && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {mode === 'create' && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                  <div className="sm:col-span-6">
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Tên bộ đề mới <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={newQuizTitle}
                      onChange={(e) => setNewQuizTitle(e.target.value)}
                      placeholder="Nhập tên bộ đề..."
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-6">
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Mô tả ngắn (tùy chọn)
                    </label>
                    <input
                      type="text"
                      value={newQuizDescription}
                      onChange={(e) => {
                        isAutoDescriptionRef.current = false;
                        setNewQuizDescription(e.target.value);
                      }}
                      placeholder="Mô tả bộ đề..."
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-700">
                    Tổng cộng: {questions.length} câu
                  </span>

                  {unresolvedCount > 0 ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      {unresolvedCount} câu cần kiểm tra đáp án
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Tất cả câu đã đủ đáp án
                    </span>
                  )}

                  {fileSummaries.map((fs, i) => (
                    <span
                      key={i}
                      className="hidden rounded-full bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 ring-1 ring-slate-200 md:inline-flex"
                    >
                      {fs.filename}: {fs.question_count} câu
                    </span>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setOnlyNeedsReview((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                    onlyNeedsReview
                      ? 'border-amber-500 bg-amber-500 text-white shadow-xs'
                      : 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                  }`}
                >
                  <Filter className="h-3.5 w-3.5" />
                  Chỉ xem câu chưa có đáp án ({unresolvedCount})
                </button>
              </div>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
              {visibleQuestions.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-6 py-12 text-center">
                  <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-500" />
                  <p className="mt-2 text-sm font-semibold text-slate-800">
                    {onlyNeedsReview
                      ? 'Tuyệt vời! Không còn câu nào thiếu đáp án.'
                      : 'Chưa có câu hỏi nào trong danh sách.'}
                  </p>
                  {onlyNeedsReview && (
                    <button
                      type="button"
                      onClick={() => setOnlyNeedsReview(false)}
                      className="mt-3 rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      Hiển thị lại tất cả {questions.length} câu
                    </button>
                  )}
                </div>
              ) : (
                visibleQuestions.map((q) => {
                  const isMissingAnswer = checkNeedsReview(q);
                  const typeMeta = getQuestionTypeMeta(q.type);
                  const detInfo = isMissingAnswer
                    ? DETECTION_LABELS.none
                    : DETECTION_LABELS[q.detection_method] || DETECTION_LABELS.format;

                  return (
                    <article
                      key={q._localId}
                      className={`rounded-2xl border-2 p-4 transition ${
                        isMissingAnswer
                          ? 'border-amber-400 bg-amber-50/45 ring-1 ring-amber-200'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      {/* Top Header with 7-Type Dropdown Switcher */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex h-6 items-center rounded-lg bg-slate-900 px-2 text-xs font-bold text-white">
                            Câu {q._orderNum}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${typeMeta.badgeClass}`}
                          >
                            {typeMeta.shortLabel}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${detInfo.cls}`}
                          >
                            {isMissingAnswer && <AlertTriangle className="h-3 w-3" />}
                            {detInfo.text}
                          </span>
                          {q.source_file && (
                            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
                              {q.source_file}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <select
                            aria-label={`Định dạng câu ${q._orderNum}`}
                            value={q.type}
                            onChange={(e) =>
                              handleChangeQuestionType(q._localId, e.target.value)
                            }
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs transition hover:border-indigo-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
                          >
                            {TYPE_SELECT_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>

                          <button
                            type="button"
                            onClick={() => handleDeleteQuestion(q._localId)}
                            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-400 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                            title="Xóa câu hỏi này"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Question Stem */}
                      <textarea
                        rows={2}
                        value={q.content}
                        onChange={(e) =>
                          updateQuestion(q._localId, (prev) => ({
                            ...prev,
                            content: e.target.value,
                          }))
                        }
                        placeholder="Nhập nội dung câu hỏi..."
                        className="mt-3 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none"
                      />

                      {/* 1. MCQ / CHECKBOX */}
                      {(q.type === 'mcq' || q.type === 'checkbox') && (
                        <div className="mt-3 space-y-2.5">
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {(q.data_json.options || []).map((optText, optIdx) => {
                              const isCorrect = (q.data_json.correct || []).includes(optIdx);
                              return (
                                <div
                                  key={optIdx}
                                  className={`flex items-center gap-2 rounded-xl border px-2.5 py-1.5 transition ${
                                    isCorrect
                                      ? 'border-emerald-400 bg-emerald-50/80'
                                      : 'border-slate-200 bg-white'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleToggleCorrectOption(q._localId, optIdx)
                                    }
                                    title={
                                      isCorrect
                                        ? 'Đáp án đúng (nhấn để bỏ chọn)'
                                        : 'Nhấn để chọn làm đáp án đúng'
                                    }
                                    className={`flex h-7 w-7 shrink-0 items-center justify-center border text-xs font-bold transition ${
                                      q.type === 'mcq' ? 'rounded-full' : 'rounded-lg'
                                    } ${
                                      isCorrect
                                        ? 'border-emerald-600 bg-emerald-600 text-white'
                                        : 'border-slate-300 bg-slate-50 text-slate-500 hover:border-emerald-400 hover:text-emerald-700'
                                    }`}
                                  >
                                    {isCorrect ? (
                                      <Check className="h-3.5 w-3.5" />
                                    ) : (
                                      getOptionLabel(optIdx)
                                    )}
                                  </button>
                                  <input
                                    type="text"
                                    value={optText}
                                    onChange={(e) =>
                                      handleOptionTextChange(
                                        q._localId,
                                        optIdx,
                                        e.target.value
                                      )
                                    }
                                    placeholder={`Đáp án ${getOptionLabel(optIdx)}...`}
                                    className="min-w-0 flex-1 bg-transparent py-0.5 text-sm text-slate-800 focus:outline-none"
                                  />
                                  {(q.data_json.options || []).length > 2 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleRemoveOption(q._localId, optIdx)
                                      }
                                      className="rounded p-1 text-slate-300 hover:text-rose-600"
                                    >
                                      <X className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                          {(q.data_json.options || []).length < 8 && (
                            <button
                              type="button"
                              onClick={() => handleAddOption(q._localId)}
                              className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-200"
                            >
                              <Plus className="h-3 w-3" />
                              Thêm đáp án
                            </button>
                          )}
                        </div>
                      )}

                      {/* 2. FILL BLANK */}
                      {q.type === 'fill_blank' && (
                        <div className="mt-3 space-y-2.5 rounded-xl border border-teal-200/80 bg-teal-50/35 p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold text-teal-800">
                              Đáp án chấp nhận (Nhập từ bàn phím):
                            </span>
                            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-slate-600">
                              <input
                                type="checkbox"
                                checked={Boolean(q.data_json.case_sensitive)}
                                onChange={(e) =>
                                  handleToggleCaseSensitive(q._localId, e.target.checked)
                                }
                                className="h-3.5 w-3.5 rounded accent-teal-600"
                              />
                              Phân biệt HOA/thường
                            </label>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {(q.data_json.accepted_answers || []).map((ansVal, aIdx) => (
                              <div
                                key={aIdx}
                                className="flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-2.5 py-1"
                              >
                                <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                                <input
                                  type="text"
                                  value={ansVal}
                                  onChange={(e) =>
                                    handleFillBlankAnswerChange(
                                      q._localId,
                                      aIdx,
                                      e.target.value
                                    )
                                  }
                                  placeholder="Nhập đáp án đúng..."
                                  className="w-44 bg-transparent text-xs font-semibold text-emerald-950 focus:outline-none"
                                />
                                {(q.data_json.accepted_answers || []).length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleRemoveFillBlankAnswer(q._localId, aIdx)
                                    }
                                    className="text-slate-400 hover:text-rose-600"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            ))}
                            <button
                              type="button"
                              onClick={() => handleAddFillBlankAnswer(q._localId)}
                              className="inline-flex items-center gap-1 rounded-xl bg-teal-100 px-2.5 py-1 text-xs font-semibold text-teal-800 hover:bg-teal-200"
                            >
                              <Plus className="h-3 w-3" />
                              Thêm đáp án
                            </button>
                          </div>
                        </div>
                      )}

                      {/* 3. TRUE / FALSE GROUP */}
                      {q.type === 'true_false_group' && (
                        <div className="mt-3 space-y-2">
                          {(q.data_json.statements || []).map((stmt, sIdx) => (
                            <div
                              key={sIdx}
                              className={`flex flex-col gap-2 rounded-xl border p-2.5 sm:flex-row sm:items-center ${
                                typeof stmt.answer !== 'boolean' || !stmt.text?.trim()
                                  ? 'border-amber-400 bg-amber-50'
                                  : 'border-slate-200 bg-slate-50/50'
                              }`}
                            >
                              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-cyan-700 text-xs font-bold text-white">
                                {getStatementLetter(sIdx)}.
                              </span>
                              <input
                                type="text"
                                value={stmt.text}
                                onChange={(e) =>
                                  handleStatementChange(
                                    q._localId,
                                    sIdx,
                                    'text',
                                    e.target.value
                                  )
                                }
                                placeholder={`Nội dung ý ${getStatementLetter(sIdx)}...`}
                                className="flex-1 bg-transparent text-sm text-slate-800 focus:outline-none"
                              />
                              <div className="flex shrink-0 items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleStatementChange(q._localId, sIdx, 'answer', true)
                                  }
                                  className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                                    stmt.answer === true
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-emerald-50'
                                  }`}
                                >
                                  Đúng
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleStatementChange(q._localId, sIdx, 'answer', false)
                                  }
                                  className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                                    stmt.answer === false
                                      ? 'bg-rose-600 text-white'
                                      : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-rose-50'
                                  }`}
                                >
                                  Sai
                                </button>
                                {(q.data_json.statements || []).length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveStatement(q._localId, sIdx)}
                                    className="rounded p-1 text-slate-400 hover:text-rose-600"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                          <button
                            type="button"
                            onClick={() => handleAddStatement(q._localId)}
                            className="inline-flex items-center gap-1 rounded-lg bg-cyan-50 px-2.5 py-1 text-xs font-semibold text-cyan-800 hover:bg-cyan-100"
                          >
                            <Plus className="h-3 w-3" />
                            Thêm phát biểu
                          </button>
                        </div>
                      )}

                      {/* 4. REORDER */}
                      {q.type === 'reorder' && (
                        <div className="mt-3 space-y-2 rounded-xl border border-rose-200/80 bg-rose-50/30 p-3">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-rose-800">
                              Các bước theo ĐÚNG THỨ TỰ CHUẨN:
                            </span>
                            {(q.data_json.items || []).length < 10 && (
                              <button
                                type="button"
                                onClick={() => handleAddReorderItem(q._localId)}
                                className="inline-flex items-center gap-1 rounded-lg bg-rose-100 px-2.5 py-1 text-[11px] font-semibold text-rose-800 hover:bg-rose-200"
                              >
                                <Plus className="h-3 w-3" />
                                Thêm bước
                              </button>
                            )}
                          </div>

                          <div className="space-y-1.5">
                            {(q.data_json.items || []).map((itemVal, idx) => (
                              <div key={idx} className="flex items-center gap-2">
                                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-rose-600 text-xs font-bold text-white">
                                  {idx + 1}
                                </span>
                                <input
                                  type="text"
                                  value={itemVal}
                                  onChange={(e) =>
                                    handleReorderItemChange(
                                      q._localId,
                                      idx,
                                      e.target.value
                                    )
                                  }
                                  placeholder={`Nội dung bước #${idx + 1}...`}
                                  className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900 focus:border-indigo-500 focus:outline-none"
                                />
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() =>
                                    handleMoveReorderItem(q._localId, idx, -1)
                                  }
                                  className="rounded-lg border border-slate-200 bg-white p-1 text-slate-500 hover:bg-slate-50 disabled:opacity-30"
                                  title="Đưa lên"
                                >
                                  <ArrowUp className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === (q.data_json.items || []).length - 1}
                                  onClick={() =>
                                    handleMoveReorderItem(q._localId, idx, 1)
                                  }
                                  className="rounded-lg border border-slate-200 bg-white p-1 text-slate-500 hover:bg-slate-50 disabled:opacity-30"
                                  title="Đưa xuống"
                                >
                                  <ArrowDown className="h-3.5 w-3.5" />
                                </button>
                                {(q.data_json.items || []).length > 2 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleRemoveReorderItem(q._localId, idx)
                                    }
                                    className="rounded p-1 text-slate-400 hover:text-rose-600"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* 5. DRAG & DROP */}
                      {q.type === 'drag_drop' && (
                        <div className="mt-3 space-y-3 rounded-xl border border-indigo-200/80 bg-indigo-50/30 p-3">
                          <div>
                            <div className="mb-1 flex items-center justify-between">
                              <label className="text-[11px] font-bold text-indigo-800">
                                Đoạn mẫu (`{'{{0}}'}`, `{'{{1}}'}`...):
                              </label>
                              <button
                                type="button"
                                onClick={() => handleAddDragDropBlank(q._localId)}
                                className="inline-flex items-center gap-1 rounded-lg bg-indigo-100 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-200"
                              >
                                <Plus className="h-3 w-3" />
                                Thêm ô trống {`{{${(q.data_json.blanks || []).length}}}`}
                              </button>
                            </div>
                            <textarea
                              rows={2}
                              value={q.data_json.template || ''}
                              onChange={(e) =>
                                handleDragDropTemplateChange(q._localId, e.target.value)
                              }
                              placeholder="Ví dụ: Thủ đô của {{0}} là {{1}}."
                              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
                            />
                          </div>

                          <div className="rounded-lg border border-indigo-100 bg-white px-3 py-2 text-xs text-slate-700">
                            <span className="mr-1.5 font-semibold text-indigo-700">
                              Xem trước:
                            </span>
                            {parseDragDropTemplate(q.data_json.template || '').map(
                              (seg, sIdx) =>
                                seg.kind === 'text' ? (
                                  <span key={sIdx}>{seg.value}</span>
                                ) : (
                                  <span
                                    key={sIdx}
                                    className="mx-1 inline-flex rounded bg-emerald-600 px-2 py-0.5 font-bold text-white"
                                  >
                                    {q.data_json.blanks?.[seg.index] ||
                                      `{{${seg.index}}}`}
                                  </span>
                                )
                            )}
                          </div>

                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {(q.data_json.blanks || []).map((bVal, bIdx) => {
                              const inTpl = String(q.data_json.template || '').includes(
                                `{{${bIdx}}}`
                              );
                              return (
                                <div key={bIdx} className="flex items-center gap-1.5">
                                  <span className="inline-flex h-7 min-w-12 items-center justify-center rounded-lg bg-indigo-600 px-2 font-mono text-xs font-bold text-white">
                                    {`{{${bIdx}}}`}
                                  </span>
                                  <input
                                    type="text"
                                    value={bVal}
                                    onChange={(e) =>
                                      handleDragDropBlankChange(
                                        q._localId,
                                        bIdx,
                                        e.target.value
                                      )
                                    }
                                    placeholder={`Đáp án ô {{${bIdx}}}...`}
                                    className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-900 focus:border-indigo-500 focus:outline-none"
                                  />
                                  {!inTpl && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleInsertPlaceholder(q._localId, bIdx)
                                      }
                                      className="rounded-lg bg-amber-100 px-2 py-1 text-[10px] font-semibold text-amber-800 hover:bg-amber-200"
                                    >
                                      Chèn
                                    </button>
                                  )}
                                  {(q.data_json.blanks || []).length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleRemoveDragDropBlank(q._localId, bIdx)
                                      }
                                      className="rounded p-1 text-slate-400 hover:text-rose-600"
                                    >
                                      <X className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 border-t border-indigo-100 pt-2">
                            <span className="text-[11px] font-semibold text-slate-500">
                              Từ gây nhiễu:
                            </span>
                            {(q.data_json.distractors || []).map((dVal, dIdx) => (
                              <div
                                key={dIdx}
                                className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-0.5"
                              >
                                <input
                                  type="text"
                                  value={dVal}
                                  onChange={(e) =>
                                    handleDistractorChange(
                                      q._localId,
                                      dIdx,
                                      e.target.value
                                    )
                                  }
                                  placeholder="Từ nhiễu..."
                                  className="w-28 bg-transparent text-xs text-slate-800 focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleRemoveDistractor(q._localId, dIdx)}
                                  className="text-slate-400 hover:text-rose-600"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </div>
                            ))}
                            <button
                              type="button"
                              onClick={() => handleAddDistractor(q._localId)}
                              className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
                            >
                              <Plus className="h-3 w-3" />
                              Thêm nhiễu
                            </button>
                          </div>
                        </div>
                      )}

                      {/* 6. MATCH PAIRS + DISTRACTORS */}
                      {q.type === 'match' && (
                        <div className="mt-3 space-y-2.5 rounded-xl border border-amber-200/80 bg-amber-50/30 p-3">
                          <div className="space-y-1.5">
                            {(q.data_json.pairs || []).map((pair, pIdx) => (
                              <div
                                key={pIdx}
                                className="grid grid-cols-[1fr_auto_1fr_auto] items-center gap-2"
                              >
                                <input
                                  type="text"
                                  value={pair.left}
                                  onChange={(e) =>
                                    handleMatchPairChange(
                                      q._localId,
                                      pIdx,
                                      'left',
                                      e.target.value
                                    )
                                  }
                                  placeholder="Vế trái..."
                                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900 focus:border-indigo-500 focus:outline-none"
                                />
                                <ArrowRight className="h-3.5 w-3.5 text-amber-600" />
                                <input
                                  type="text"
                                  value={pair.right}
                                  onChange={(e) =>
                                    handleMatchPairChange(
                                      q._localId,
                                      pIdx,
                                      'right',
                                      e.target.value
                                    )
                                  }
                                  placeholder="Đáp án ghép đúng..."
                                  className="rounded-lg border border-emerald-300 bg-emerald-50/40 px-2.5 py-1.5 text-xs font-semibold text-emerald-900 focus:border-indigo-500 focus:outline-none"
                                />
                                {(q.data_json.pairs || []).length > 2 && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveMatchPair(q._localId, pIdx)}
                                    className="rounded p-1 text-slate-400 hover:text-rose-600"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 border-t border-amber-200/60 pt-2">
                            <button
                              type="button"
                              onClick={() => handleAddMatchPair(q._localId)}
                              className="inline-flex items-center gap-1 rounded-lg bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-200"
                            >
                              <Plus className="h-3 w-3" />
                              Thêm cặp
                            </button>
                            <span className="ml-2 text-[11px] font-semibold text-slate-500">
                              Phương án nhiễu:
                            </span>
                            {(q.data_json.distractors || []).map((dVal, dIdx) => (
                              <div
                                key={dIdx}
                                className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-0.5"
                              >
                                <input
                                  type="text"
                                  value={dVal}
                                  onChange={(e) =>
                                    handleDistractorChange(
                                      q._localId,
                                      dIdx,
                                      e.target.value
                                    )
                                  }
                                  placeholder="Nhiễu..."
                                  className="w-28 bg-transparent text-xs text-slate-800 focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleRemoveDistractor(q._localId, dIdx)}
                                  className="text-slate-400 hover:text-rose-600"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </div>
                            ))}
                            <button
                              type="button"
                              onClick={() => handleAddDistractor(q._localId)}
                              className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
                            >
                              <Plus className="h-3 w-3" />
                              Thêm nhiễu
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Explanation */}
                      <div className="mt-2.5">
                        <input
                          type="text"
                          value={q.explanation}
                          onChange={(e) =>
                            updateQuestion(q._localId, (prev) => ({
                              ...prev,
                              explanation: e.target.value,
                            }))
                          }
                          placeholder="Giải thích đáp án (tùy chọn)..."
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
                        />
                      </div>
                    </article>
                  );
                })
              )}
            </div>

            {/* Sticky Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => {
                  setStep('upload');
                  setError('');
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
              >
                <ArrowLeft className="h-4 w-4" />
                Chọn file khác
              </button>

              <div className="flex items-center gap-3">
                {unresolvedCount > 0 && (
                  <span className="text-xs font-semibold text-amber-700">
                    Còn {unresolvedCount} câu chưa hoàn thiện đáp án
                  </span>
                )}
                <button
                  type="button"
                  disabled={isSaving || questions.length === 0}
                  onClick={handleSaveImported}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Save className="h-4 w-4" />
                  {isSaving
                    ? 'Đang lưu...'
                    : mode === 'append'
                      ? `Thêm ${questions.length} câu vào bộ đề`
                      : `Lưu bộ đề (${questions.length} câu)`}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
