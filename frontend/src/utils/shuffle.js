export const QUESTION_TYPE_LIST = [
  'mcq',
  'checkbox',
  'true_false_group',
  'fill_blank',
  'match',
  'reorder',
  'drag_drop',
];

export const QUESTION_TYPE_META = {
  mcq: {
    label: '1 đáp án (mcq)',
    shortLabel: '1 đáp án',
    badgeClass: 'bg-sky-50 text-sky-700',
    playHint: 'Chọn 1 đáp án đúng nhất',
  },
  checkbox: {
    label: 'Nhiều đáp án (checkbox)',
    shortLabel: 'Nhiều đáp án',
    badgeClass: 'bg-violet-50 text-violet-700',
    playHint: 'Chọn tất cả đáp án đúng',
  },
  true_false_group: {
    label: 'Nhập Đúng/Sai từng ý (a, b, c...)',
    shortLabel: 'Đúng/Sai từng ý',
    badgeClass: 'bg-cyan-50 text-cyan-700',
    playHint: 'Gõ Đúng/Sai (hoặc đ, d, s) cho từng ý — nhấn Enter/Tab để sang ý tiếp theo',
  },
  fill_blank: {
    label: 'Điền chỗ trống',
    shortLabel: 'Điền chỗ trống',
    badgeClass: 'bg-teal-50 text-teal-700',
    playHint: 'Nhập đáp án chính xác vào ô trống',
  },
  match: {
    label: 'Nối cặp',
    shortLabel: 'Nối cặp',
    badgeClass: 'bg-amber-50 text-amber-700',
    playHint: 'Chọn một mục bên trái rồi chọn mục tương ứng bên phải để nối cặp',
  },
  reorder: {
    label: 'Sắp xếp thứ tự',
    shortLabel: 'Sắp xếp',
    badgeClass: 'bg-rose-50 text-rose-700',
    playHint: 'Kéo thả các thẻ để sắp xếp theo đúng thứ tự từ trên xuống dưới',
  },
  drag_drop: {
    label: 'Kéo thả chỗ trống',
    shortLabel: 'Kéo thả',
    badgeClass: 'bg-indigo-50 text-indigo-700',
    playHint: 'Kéo thả (hoặc nhấn chọn) từ vựng vào đúng chỗ trống trong câu',
  },
};

export function getQuestionTypeMeta(type) {
  return (
    QUESTION_TYPE_META[type] || {
      label: type || 'Câu hỏi',
      shortLabel: type || 'Câu hỏi',
      badgeClass: 'bg-slate-100 text-slate-700',
      playHint: 'Trả lời câu hỏi bên dưới',
    }
  );
}

/**
 * Fisher-Yates (Knuth) unbiased in-place shuffle returning a new array.
 */
export function fisherYatesShuffle(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/**
 * Shuffles items and avoids returning the exact original order when length >= 2.
 */
export function fisherYatesNonIdentity(items) {
  if (items.length < 2) return [...items];
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const shuffled = fisherYatesShuffle(items);
    const sameOrder = shuffled.every((item, idx) => item === items[idx]);
    if (!sameOrder) return shuffled;
  }
  const rotated = [...items.slice(1), items[0]];
  return rotated;
}

/**
 * Parses a drag_drop template string with {{0}}, {{1}} placeholders into ordered segments.
 */
export function parseDragDropTemplate(template = '') {
  const segments = [];
  const regex = /\{\{(\d+)\}\}/g;
  let lastIndex = 0;
  let match = regex.exec(template);

  while (match !== null) {
    if (match.index > lastIndex) {
      segments.push({ kind: 'text', value: template.slice(lastIndex, match.index) });
    }
    segments.push({ kind: 'blank', index: Number(match[1]) });
    lastIndex = regex.lastIndex;
    match = regex.exec(template);
  }

  if (lastIndex < template.length) {
    segments.push({ kind: 'text', value: template.slice(lastIndex) });
  }

  return segments;
}

/**
 * Prepares questions for a play session according to session settings.
 * Supports all 6 question types: mcq, checkbox, fill_blank, match, reorder, drag_drop.
 */
export function prepareQuizSession(questions, settings) {
  const orderedQuestions = settings.shuffle_questions
    ? fisherYatesShuffle(questions)
    : [...questions];

  return orderedQuestions.map((question) => {
    const type = question.type || 'mcq';
    const data = question.data_json || {};

    if (type === 'mcq' || type === 'checkbox') {
      const rawOptions = Array.isArray(data.options) ? data.options : [];
      const rawCorrect = Array.isArray(data.correct) ? data.correct : [];
      const correctOriginalSet = new Set(rawCorrect);

      const indexedOptions = rawOptions.map((text, originalIndex) => ({
        text,
        originalIndex,
      }));

      const displayOptions = settings.shuffle_options
        ? fisherYatesShuffle(indexedOptions)
        : indexedOptions;

      const correctDisplayIndices = displayOptions
        .map((opt, displayIdx) =>
          correctOriginalSet.has(opt.originalIndex) ? displayIdx : -1
        )
        .filter((displayIdx) => displayIdx !== -1);

      return {
        ...question,
        displayOptions,
        correctDisplayIndices,
      };
    }

    if (type === 'fill_blank') {
      return {
        ...question,
        acceptedAnswers: Array.isArray(data.accepted_answers)
          ? data.accepted_answers
          : [],
        caseSensitive: Boolean(data.case_sensitive),
      };
    }

    if (type === 'match') {
      const rawPairs = Array.isArray(data.pairs) ? data.pairs : [];
      const rawDistractors = Array.isArray(data.distractors) ? data.distractors : [];
      const baseLeft = rawPairs.map((pair, pairIndex) => ({
        id: `left-${question.id}-${pairIndex}`,
        text: pair.left,
        pairIndex,
      }));
      const baseRight = [
        ...rawPairs.map((pair, pairIndex) => ({
          id: `right-${question.id}-${pairIndex}`,
          text: pair.right,
          pairIndex,
          isDistractor: false,
        })),
        ...rawDistractors
          .filter((d) => typeof d === 'string' && d.trim())
          .map((text, dIdx) => ({
            id: `right-dist-${question.id}-${dIdx}`,
            text: text.trim(),
            pairIndex: rawPairs.length + dIdx,
            isDistractor: true,
          })),
      ];

      const leftItems = settings.shuffle_options
        ? fisherYatesShuffle(baseLeft)
        : baseLeft;
      const rightItems = fisherYatesNonIdentity(baseRight);

      return {
        ...question,
        rawPairs,
        distractors: rawDistractors,
        leftItems,
        rightItems,
      };
    }

    if (type === 'true_false_group') {
      const rawStatements = Array.isArray(data.statements) ? data.statements : [];
      const indexed = rawStatements.map((stmt, originalIndex) => ({
        id: `tf-${question.id}-${originalIndex}`,
        text: stmt.text || '',
        answer: Boolean(stmt.answer),
        originalIndex,
      }));
      const statements = settings.shuffle_options
        ? fisherYatesShuffle(indexed)
        : indexed;

      return {
        ...question,
        statements,
      };
    }

    if (type === 'reorder') {
      const rawItems = Array.isArray(data.items) ? data.items : [];
      const baseItems = rawItems.map((text, correctIndex) => ({
        id: `reorder-${question.id}-${correctIndex}`,
        text,
        correctIndex,
      }));
      const initialItems = fisherYatesNonIdentity(baseItems);

      return {
        ...question,
        correctItems: rawItems,
        initialItems,
      };
    }

    if (type === 'drag_drop') {
      const template = String(data.template || '');
      const blanks = Array.isArray(data.blanks) ? data.blanks : [];
      const distractors = Array.isArray(data.distractors) ? data.distractors : [];
      const allTokens = [...blanks, ...distractors].map((text, idx) => ({
        id: `token-${question.id}-${idx}`,
        text,
      }));
      const wordBank = fisherYatesShuffle(allTokens);

      return {
        ...question,
        template,
        blanks,
        distractors,
        groups: Array.isArray(data.groups) && data.groups.length > 0 ? data.groups : null,
        wordBank,
      };
    }

    return { ...question };
  });
}

export function getInitialAnswerState(preparedQuestion) {
  if (!preparedQuestion) return null;
  switch (preparedQuestion.type) {
    case 'mcq':
    case 'checkbox':
      return [];
    case 'fill_blank':
      return '';
    case 'match':
      return {};
    case 'reorder':
      return [...(preparedQuestion.initialItems || [])];
    case 'drag_drop':
      return Array(preparedQuestion.blanks?.length || 0).fill(null);
    case 'true_false_group':
      return {};
    default:
      return null;
  }
}

export function parseTrueFalseInput(rawValue) {
  if (typeof rawValue === 'boolean') return rawValue;
  const normalized = String(rawValue || '').trim().toLowerCase();
  if (!normalized) return null;
  if (['đúng', 'dung', 'đ', 'd', 'true'].includes(normalized)) {
    return true;
  }
  if (['sai', 's', 'false'].includes(normalized)) {
    return false;
  }
  return null;
}

export function getStatementLetter(index) {
  return String.fromCharCode(97 + index);
}

/**
 * Evaluates drag_drop slots with optional column-group order independence.
 * When `groups` (e.g. [[0, 1], [2, 3]]) is provided, cards placed in any order
 * within the same column group are graded as a multiset.
 */
export function evaluateDragDropSlots(blanks = [], userWords = [], groups = null) {
  const count = blanks.length;
  const slotResults = Array.from({ length: count }, (_, idx) => ({
    isCorrect: false,
    expectedHint: blanks[idx] || '',
  }));

  if (count === 0) {
    return { allCorrect: false, slotResults };
  }

  const hasValidGroups =
    Array.isArray(groups) &&
    groups.length > 0 &&
    groups.every(
      (grp) =>
        Array.isArray(grp) &&
        grp.length > 0 &&
        grp.every((i) => Number.isInteger(i) && i >= 0 && i < count)
    );

  if (!hasValidGroups) {
    let allCorrect = true;
    for (let idx = 0; idx < count; idx += 1) {
      const userNorm = String(userWords[idx] || '').trim().toLowerCase();
      const expNorm = String(blanks[idx] || '').trim().toLowerCase();
      const ok = Boolean(expNorm) && userNorm === expNorm;
      slotResults[idx] = { isCorrect: ok, expectedHint: blanks[idx] || '' };
      if (!ok) allCorrect = false;
    }
    return { allCorrect, slotResults };
  }

  const covered = new Set();
  for (const grp of groups) {
    const remainingPool = grp.map((idx) => ({
      raw: blanks[idx] || '',
      norm: String(blanks[idx] || '').trim().toLowerCase(),
    }));
    const unmatchedSlots = [];

    for (const slotIdx of grp) {
      covered.add(slotIdx);
      const userNorm = String(userWords[slotIdx] || '').trim().toLowerCase();
      const matchPos = remainingPool.findIndex(
        (entry) => entry.norm && entry.norm === userNorm
      );
      if (matchPos !== -1) {
        const [matched] = remainingPool.splice(matchPos, 1);
        slotResults[slotIdx] = { isCorrect: true, expectedHint: matched.raw };
      } else {
        unmatchedSlots.push(slotIdx);
      }
    }

    unmatchedSlots.forEach((slotIdx, i) => {
      slotResults[slotIdx] = {
        isCorrect: false,
        expectedHint: remainingPool[i]?.raw || blanks[slotIdx] || '',
      };
    });
  }

  // Fallback for any slot not listed in groups
  for (let idx = 0; idx < count; idx += 1) {
    if (!covered.has(idx)) {
      const userNorm = String(userWords[idx] || '').trim().toLowerCase();
      const expNorm = String(blanks[idx] || '').trim().toLowerCase();
      slotResults[idx] = {
        isCorrect: Boolean(expNorm) && userNorm === expNorm,
        expectedHint: blanks[idx] || '',
      };
    }
  }

  return {
    allCorrect: slotResults.every((r) => r.isCorrect),
    slotResults,
  };
}

/**
 * Parses column-grouped drag_drop templates of the form:
 *   "Column 1:\n• {{0}}\n• {{1}}\n\nColumn 2:\n• {{2}}\n• {{3}}"
 * Returns [{ title, indices }] if matched cleanly, else null.
 */
export function parseColumnDragDropBlocks(template, groups) {
  if (!Array.isArray(groups) || groups.length === 0) return null;
  const blocks = String(template || '')
    .trim()
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);
  if (blocks.length !== groups.length) return null;

  const parsed = [];
  for (let i = 0; i < blocks.length; i += 1) {
    const lines = blocks[i]
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) return null;

    const headerLine = lines[0];
    if (/\{\{\d+\}\}/.test(headerLine)) return null;

    const slotIndices = [];
    for (const line of lines.slice(1)) {
      const matches = [...line.matchAll(/\{\{(\d+)\}\}/g)];
      if (matches.length === 0) return null;
      for (const m of matches) {
        slotIndices.push(Number(m[1]));
      }
    }

    const expectedGrp = groups[i];
    if (
      slotIndices.length !== expectedGrp.length ||
      slotIndices.some((val, idx) => val !== expectedGrp[idx])
    ) {
      return null;
    }

    parsed.push({
      title: headerLine.replace(/:\s*$/, '').trim(),
      indices: slotIndices,
    });
  }
  return parsed;
}

export function isAnswerReadyToConfirm(preparedQuestion, answerState) {
  if (!preparedQuestion) return false;
  switch (preparedQuestion.type) {
    case 'mcq':
    case 'checkbox':
      return Array.isArray(answerState) && answerState.length > 0;
    case 'fill_blank':
      return typeof answerState === 'string' && answerState.trim().length > 0;
    case 'match': {
      const total = preparedQuestion.rawPairs?.length || 0;
      return total > 0 && Object.keys(answerState || {}).length === total;
    }
    case 'reorder':
      return Array.isArray(answerState) && answerState.length > 0;
    case 'drag_drop': {
      const total = preparedQuestion.blanks?.length || 0;
      return (
        total > 0 &&
        Array.isArray(answerState) &&
        answerState.length === total &&
        answerState.every(Boolean)
      );
    }
    case 'true_false_group': {
      const total = preparedQuestion.statements?.length || 0;
      if (total === 0 || !answerState || typeof answerState !== 'object') return false;
      return preparedQuestion.statements.every(
        (_, idx) => parseTrueFalseInput(answerState[idx]) !== null
      );
    }
    default:
      return false;
  }
}

/**
 * Exact set equality check between selected display indices and correct display indices.
 */
export function isAnswerCorrect(selectedDisplayIndices, correctDisplayIndices) {
  if (!Array.isArray(selectedDisplayIndices) || !Array.isArray(correctDisplayIndices)) {
    return false;
  }
  const sortedSelected = [...new Set(selectedDisplayIndices)].sort((a, b) => a - b);
  const sortedCorrect = [...new Set(correctDisplayIndices)].sort((a, b) => a - b);

  if (sortedSelected.length !== sortedCorrect.length) {
    return false;
  }
  return sortedSelected.every((val, idx) => val === sortedCorrect[idx]);
}

/**
 * Evaluates user's answer for any of the 6 question types.
 * Returns { isCorrect, userAnswerJson, displaySnapshot }.
 */
export function evaluateQuestionAnswer(preparedQuestion, answerState) {
  const type = preparedQuestion.type;

  if (type === 'mcq' || type === 'checkbox') {
    const selectedDisplay = Array.isArray(answerState)
      ? [...new Set(answerState)].sort((a, b) => a - b)
      : [];
    const selectedOriginal = selectedDisplay
      .map((displayIdx) => preparedQuestion.displayOptions[displayIdx]?.originalIndex)
      .filter((origIdx) => origIdx !== undefined)
      .sort((a, b) => a - b);

    return {
      isCorrect: isAnswerCorrect(selectedDisplay, preparedQuestion.correctDisplayIndices),
      userAnswerJson: selectedOriginal,
      answerSnapshot: selectedDisplay,
    };
  }

  if (type === 'fill_blank') {
    const rawText = typeof answerState === 'string' ? answerState.trim() : '';
    const accepted = preparedQuestion.acceptedAnswers || [];
    const caseSensitive = Boolean(preparedQuestion.caseSensitive);
    const normalize = (val) => {
      const trimmed = String(val || '').trim();
      return caseSensitive ? trimmed : trimmed.replace(/\s+/g, ' ').toLowerCase();
    };
    const normalizedUser = normalize(rawText);

    const matched =
      rawText.length > 0 &&
      accepted.some((ans) => normalize(ans) === normalizedUser);

    return {
      isCorrect: matched,
      userAnswerJson: rawText,
      answerSnapshot: rawText,
    };
  }

  if (type === 'match') {
    const map = answerState && typeof answerState === 'object' ? answerState : {};
    const rawPairs = preparedQuestion.rawPairs || [];
    const rightByPairIdx = new Map(
      (preparedQuestion.rightItems || []).map((item) => [item.pairIndex, item])
    );

    let allMatchedAndCorrect = rawPairs.length > 0;
    const userPairs = rawPairs.map((pair, leftPairIndex) => {
      const matchedRightPairIdx = map[leftPairIndex];
      const matchedRightObj =
        matchedRightPairIdx !== undefined
          ? rightByPairIdx.get(matchedRightPairIdx)
          : null;
      const rightText = matchedRightObj ? matchedRightObj.text : '';
      const pairIsCorrect = Boolean(
        matchedRightObj && matchedRightObj.text === pair.right
      );
      if (!pairIsCorrect) {
        allMatchedAndCorrect = false;
      }
      return {
        left: pair.left,
        right: rightText,
        expectedRight: pair.right,
        isCorrect: pairIsCorrect,
      };
    });

    return {
      isCorrect: allMatchedAndCorrect,
      userAnswerJson: userPairs.map(({ left, right }) => ({ left, right })),
      answerSnapshot: { map: { ...map }, userPairs },
    };
  }

  if (type === 'reorder') {
    const orderedItems = Array.isArray(answerState) ? answerState : [];
    const userTexts = orderedItems.map((item) => item.text);
    const correctItems = preparedQuestion.correctItems || [];
    const matched =
      userTexts.length === correctItems.length &&
      userTexts.every((text, idx) => text === correctItems[idx]);

    return {
      isCorrect: matched,
      userAnswerJson: userTexts,
      answerSnapshot: userTexts,
    };
  }

  if (type === 'drag_drop') {
    const placedTokens = Array.isArray(answerState) ? answerState : [];
    const blanks = preparedQuestion.blanks || [];
    const userWords = blanks.map((_, idx) => placedTokens[idx]?.text || '');
    const { allCorrect } = evaluateDragDropSlots(
      blanks,
      userWords,
      preparedQuestion.groups
    );

    return {
      isCorrect: allCorrect,
      userAnswerJson: userWords,
      answerSnapshot: userWords,
    };
  }

  if (type === 'true_false_group') {
    const selections = answerState && typeof answerState === 'object' ? answerState : {};
    const statements = preparedQuestion.statements || [];
    const results = statements.map((stmt, idx) => {
      const rawVal = selections[idx];
      const rawInput =
        typeof rawVal === 'string'
          ? rawVal.trim()
          : typeof rawVal === 'boolean'
            ? rawVal
              ? 'Đúng'
              : 'Sai'
            : '';
      const parsedBool = parseTrueFalseInput(rawVal);
      return {
        text: stmt.text,
        originalIndex: stmt.originalIndex,
        rawInput,
        userAnswer: parsedBool,
        expectedAnswer: Boolean(stmt.answer),
        isCorrect: parsedBool === Boolean(stmt.answer),
      };
    });

    const allCorrect =
      results.length > 0 && results.every((item) => item.isCorrect);

    const byOriginalOrder = [...results]
      .sort((a, b) => a.originalIndex - b.originalIndex)
      .map(({ text, rawInput, userAnswer, expectedAnswer, isCorrect }) => ({
        text,
        raw_input: rawInput,
        user_answer: userAnswer,
        expected: expectedAnswer,
        is_correct: isCorrect,
      }));

    return {
      isCorrect: allCorrect,
      userAnswerJson: byOriginalOrder,
      answerSnapshot: results,
    };
  }

  return {
    isCorrect: false,
    userAnswerJson: null,
    answerSnapshot: null,
  };
}

export function getOptionLabel(index) {
  return String.fromCharCode(65 + index);
}

export function formatDuration(seconds) {
  const safeSeconds = Math.max(0, Number(seconds) || 0);
  if (safeSeconds < 60) {
    return `${safeSeconds.toFixed(1)} giây`;
  }
  const mins = Math.floor(safeSeconds / 60);
  const secs = Math.round(safeSeconds % 60);
  return `${mins} phút ${secs} giây`;
}

export function formatDateVi(isoString) {
  if (!isoString) return '';
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(new Date(isoString));
  } catch {
    return '';
  }
}

export function formatDateTimeShortVi(isoString) {
  if (!isoString) return '';
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(isoString));
  } catch {
    return '';
  }
}
