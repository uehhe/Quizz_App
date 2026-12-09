import io
import re
from dataclasses import dataclass
from typing import Any, Iterator

from docx import Document
from docx.enum.text import WD_COLOR_INDEX, WD_UNDERLINE
from docx.oxml.ns import qn
from docx.oxml.table import CT_Tbl
from docx.oxml.text.paragraph import CT_P
from docx.table import Table
from docx.text.paragraph import Paragraph


QUESTION_HEADER_RE = re.compile(
    r"^\s*(?:(?:câu|cau|bài|bai|question)\s*(\d+)\s*(?:[:.)\-]\s*|\s+|$)(.*)|(\d+)\s*[.):](?:\s+(.*)|$))$",
    re.IGNORECASE,
)

# Line starting with an option marker: A., B), *C., etc.
LINE_START_OPTION_RE = re.compile(r"^\s*(\*)?\s*([A-Ha-h])\s*([.)])\s*(.*)$")

# Inline option separator on the same line: separated by tab(s) or 2+ spaces
INLINE_OPTION_RE = re.compile(r"(?:^|\t+|\s{2,})(\*)?\s*([A-Ha-h])\s*([.)])(?:\s+|(?=\S))")

# Fallback single-space inline separator for strict uppercase labels like "A. 1 B. 2 C. 3 D. 4"
INLINE_OPTION_LOOSE_RE = re.compile(r"(?:^|\s+)(\*)?\s*([A-H])\s*([.)])\s+")

ANSWER_KEY_RE = re.compile(
    r"^\s*(?:đáp\s*án(?:\s*đúng)?|dap\s*an(?:\s*dung)?|answer|key|chọn)\s*[:=\-]\s*(.+)$",
    re.IGNORECASE,
)

EXPLANATION_RE = re.compile(
    r"^\s*(?:giải\s*thích|giai\s*thich|hướng\s*dẫn(?:\s*giải)?|huong\s*dan|lời\s*giải|loi\s*giai|explanation)\s*[:=\-]?\s*(.*)$",
    re.IGNORECASE,
)

# Dạng D: Fill-in-the-blank answer line (Đáp án: ... / Trả lời: ...)
FILL_BLANK_ANSWER_RE = re.compile(
    r"^\s*(?:đáp\s*án(?:\s*đúng)?|dap\s*an(?:\s*dung)?|trả\s*lời|tra\s*loi|answer)\s*[:=\-]\s*(.+)$",
    re.IGNORECASE,
)

# Dạng A: True/False Group patterns
TF_ANSWER_LINE_RE = re.compile(
    r"^\s*(?:đáp\s*án\s*[:=\-]\s*|->\s*)?(đúng|sai)\s*\.?\s*$",
    re.IGNORECASE,
)
NUMBERED_STATEMENT_RE = re.compile(r"^\s*(?:(\d+)|([a-hA-H]))\s*[.)](?!\d)\s*(.+)$")

# Dạng B: Drag-drop placeholder patterns: ___(1)___, _(1)_, ___( 2 )___, ___1___
DRAG_PLACEHOLDER_RE = re.compile(r"_{1,}\s*\(\s*(\d+)\s*\)\s*_{1,}|_{2,}\s*(\d+)\s*_{2,}")
TABLE_1X2_BLANK_RE = re.compile(r"_{1,}\s*\(\s*\d+\s*\)\s*_{1,}|_{3,}")
RIGHT_ANSWER_NUM_PREFIX_RE = re.compile(r"^\s*(?:\(\s*\d+\s*\)|\d+\s*[.):])\s*")
TABLE_SLOT_NUM_RE = re.compile(r"^\s*(?:ô\s*trống|vị\s*trí|chỗ\s*trống)?\s*\(?\s*(\d+)\s*\)?\s*[:.]?\s*$", re.IGNORECASE)

# Dạng C: Match prompt hints & distractor label prefix
MATCH_KEYWORD_RE = re.compile(
    r"(?:ghép|nối|kéo\s*/?\s*thả|tương\s*ứng|match|pair)",
    re.IGNORECASE,
)
COLUMN_DRAG_KEYWORD_RE = re.compile(
    r"(?:vào\s*(?:đúng\s*)?cột|theo\s*cột|phân\s*loại|vào\s*(?:đúng\s*)?nhóm|vào\s*(?:đúng\s*)?bảng|kéo\s*/?\s*thả\s+.{0,60}(?:vào|theo)\s+(?:cột|nhóm|bảng))",
    re.IGNORECASE,
)
DRAG_ACTION_KEYWORD_RE = re.compile(
    r"(?:kéo\s*/?\s*thả|drag\s*(?:&|and)?\s*drop)",
    re.IGNORECASE,
)
PAIR_MATCH_VERB_RE = re.compile(r"\b(?:ghép|nối|match|pair)\b", re.IGNORECASE)
CELL_BULLET_PREFIX_RE = re.compile(r"^\s*(?:[•▪◦●○◆◇➤➔►*]|\-\s+|–\s+|—\s+)\s*")
DISTRACTOR_PREFIX_RE = re.compile(
    r"^\s*(?:phương\s*án(?:\s*nhiễu)?|các\s*phương\s*án|từ\s*gây\s*nhiễu|lựa\s*chọn|các\s*thẻ|thẻ\s*kéo|kho\s*từ|nhiễu)\s*[:\-]\s*",
    re.IGNORECASE,
)

# Noise & document chrome filters (headers, footers, page numbers, dividers, end notes)
PURE_DIVIDER_RE = re.compile(r"^[\s_\-–—=*•·.~+#/\\|]+$")
PAGE_NUMBER_RE = re.compile(
    r"^\s*(?:(?:trang|page|p\.)\s*\d+(?:\s*(?:/|of|trên)\s*\d+)?|[-–—]\s*\d+\s*[-–—])\s*$",
    re.IGNORECASE,
)
END_OF_DOC_RE = re.compile(
    r"^[\s\-–—=*~(]*hết(?:\s+(?:đề(?:\s*thi)?|bài(?:\s*thi)?|phần|tài\s*liệu|chương))?[\s\-–—=*~).!]*$",
    re.IGNORECASE,
)
SECTION_HEADING_RE = re.compile(
    r"^\s*(?:phần|chương|mục|chủ\s*đề|unit|chapter|part|section)\s+(?:[IVXLCDM]+|\d+)\b",
    re.IGNORECASE,
)
DOC_METADATA_LINE_RE = re.compile(
    r"^\s*(?:"
    r"đề\s*(?:cương|thi|kiểm\s*tra|ôn\s*tập)"
    r"|bài\s*tập\s*ôn\s*tập"
    r"|ngân\s*hàng\s*câu\s*hỏi"
    r"|tài\s*liệu\s*ôn\s*tập"
    r"|(?:họ\s*và\s*tên|họ\s*tên|mssv|mã\s*(?:sinh\s*viên|sv|đề)|lớp|khoa|trường|đại\s*học|học\s*kỳ|năm\s*học|môn\s*học|học\s*phần|giảng\s*viên|thời\s*gian\s*làm\s*bài|ngày\s*thi|điểm\s*số)\s*[:\-]"
    r")\b",
    re.IGNORECASE,
)
DOC_NOTE_LINE_RE = re.compile(
    r"^\s*(?:ghi\s*chú|lưu\s*ý|chú\s*ý)\s*[:\-]",
    re.IGNORECASE,
)
FOOTER_WISH_RE = re.compile(
    r"^\s*(?:chúc\s+(?:các\s+bạn|sinh\s+viên|em)|sinh\s+viên\s+không\s+(?:được\s+)?sử\s+dụng\s+tài\s+liệu|cán\s+bộ\s+coi\s+thi)\b",
    re.IGNORECASE,
)


def _is_skippable_chrome_line(text: str) -> bool:
    """Lines like page numbers or horizontal dividers that can appear anywhere (even mid-question across page breaks)."""
    s = (text or "").strip()
    if not s:
        return True
    if PURE_DIVIDER_RE.match(s):
        return True
    if PAGE_NUMBER_RE.match(s):
        return True
    if DOC_METADATA_LINE_RE.match(s):
        return True
    if FOOTER_WISH_RE.match(s):
        return True
    return False


def _is_section_or_end_boundary(text: str) -> bool:
    """Lines like '--- HẾT ---', 'PHẦN II: ...', or 'Ghi chú: ...' that terminate any previous question chunk."""
    s = (text or "").strip()
    if not s:
        return False
    if END_OF_DOC_RE.match(s):
        return True
    if SECTION_HEADING_RE.match(s):
        return True
    if DOC_NOTE_LINE_RE.match(s):
        return True
    return False


@dataclass(frozen=True)
class RunFormat:
    bold: bool = False
    underline: bool = False
    colored: bool = False
    highlighted: bool = False


@dataclass
class RichLine:
    text: str
    char_formats: list[RunFormat]


@dataclass
class TableBlock:
    rows: list[list[str]]
    rows_lines: list[list[list[str]]]
    flat_lines: list[RichLine]


@dataclass
class ParsedOption:
    letter: str
    text: str
    starred: bool
    label_bold: bool
    body_bold: bool
    underline: bool
    colored: bool
    highlighted: bool


def _has_run_shading_highlight(run) -> bool:
    """Detect Word text shading (<w:shd w:fill='...'>) used as highlight."""
    rpr = getattr(run._r, "rPr", None)
    if rpr is None:
        return False
    shd = rpr.find(qn("w:shd"))
    if shd is None:
        return False
    fill = (shd.get(qn("w:fill")) or "").strip().upper()
    return bool(fill and fill not in {"AUTO", "FFFFFF", "000000", "NONE", "CLEAR"})


def _extract_run_format(run) -> RunFormat:
    # 1. Bold
    is_bold = run.bold is True
    if not is_bold and run.style is not None and run.style.font is not None:
        if run.style.font.bold is True:
            is_bold = True

    # 2. Underline
    ul = run.underline
    if ul is None and run.style is not None and run.style.font is not None:
        ul = run.style.font.underline
    is_underline = (
        ul is not None
        and ul is not False
        and ul != WD_UNDERLINE.NONE
    )

    # 3. Prominent text color (RGB != None and != #000000)
    is_colored = False
    font_color = run.font.color
    rgb = font_color.rgb if font_color is not None else None
    if rgb is None and run.style is not None and run.style.font is not None:
        style_color = run.style.font.color
        rgb = style_color.rgb if style_color is not None else None
    if rgb is not None:
        hex_color = str(rgb).strip().upper()
        if hex_color and hex_color not in {"000000", "FFFFFF", "AUTO"}:
            is_colored = True

    # 4. Highlight (standard highlight_color or shading fill)
    hl = run.font.highlight_color
    is_highlighted = (
        (hl is not None and hl != WD_COLOR_INDEX.AUTO)
        or _has_run_shading_highlight(run)
    )

    return RunFormat(
        bold=is_bold,
        underline=is_underline,
        colored=is_colored,
        highlighted=is_highlighted,
    )


def _extract_paragraph_rich_lines(paragraph: Paragraph) -> list[RichLine]:
    """Convert a python-docx Paragraph into logical RichLines (splitting on Shift+Enter \\n)."""
    lines: list[RichLine] = []
    cur_chars: list[str] = []
    cur_formats: list[RunFormat] = []

    for run in paragraph.runs:
        text = run.text or ""
        if not text:
            continue
        fmt = _extract_run_format(run)
        parts = text.replace("\r\n", "\n").replace("\r", "\n").split("\n")
        for idx, part in enumerate(parts):
            if idx > 0:
                lines.append(RichLine(text="".join(cur_chars), char_formats=cur_formats))
                cur_chars = []
                cur_formats = []
            if part:
                cur_chars.extend(part)
                cur_formats.extend([fmt] * len(part))

    if cur_chars or not lines:
        lines.append(RichLine(text="".join(cur_chars), char_formats=cur_formats))

    non_empty = [line for line in lines if line.text.strip()]
    if non_empty:
        return non_empty

    # Fallback when paragraph contains text outside direct runs (e.g. hyperlinks or field codes)
    raw_text = (paragraph.text or "").replace("\r\n", "\n").replace("\r", "\n")
    if raw_text.strip():
        default_fmt = RunFormat()
        return [
            RichLine(text=part, char_formats=[default_fmt] * len(part))
            for part in raw_text.split("\n")
            if part.strip()
        ]
    return []


def _extract_table_block(table: Table, doc: Document) -> TableBlock:
    """Extract structured 2D rows, per-cell paragraph/line arrays, and flattened RichLines."""
    rows_text: list[list[str]] = []
    rows_lines: list[list[list[str]]] = []
    flat_lines: list[RichLine] = []
    seen_flat_cells: set[Any] = set()

    for row in table.rows:
        row_cells: list[str] = []
        row_cell_lines: list[list[str]] = []
        seen_in_row: set[Any] = set()
        for cell in row.cells:
            tc = cell._tc
            if tc in seen_in_row:
                continue
            seen_in_row.add(tc)

            cell_lines: list[RichLine] = []
            for child in tc.iterchildren():
                if isinstance(child, CT_P):
                    cell_lines.extend(_extract_paragraph_rich_lines(Paragraph(child, doc)))
                elif isinstance(child, CT_Tbl):
                    nested = _extract_table_block(Table(child, doc), doc)
                    cell_lines.extend(nested.flat_lines)

            cell_line_texts = [ln.text.strip() for ln in cell_lines if ln.text.strip()]
            cell_text = " ".join(cell_line_texts).strip()
            row_cells.append(cell_text)
            row_cell_lines.append(cell_line_texts)

            if tc not in seen_flat_cells:
                seen_flat_cells.add(tc)
                flat_lines.extend(cell_lines)

        if any(c.strip() for c in row_cells):
            rows_text.append(row_cells)
            rows_lines.append(row_cell_lines)

    return TableBlock(rows=rows_text, rows_lines=rows_lines, flat_lines=flat_lines)


def _iter_doc_items(doc: Document) -> Iterator[RichLine | TableBlock]:
    """Yield RichLines and TableBlocks in exact document order."""
    for child in doc.element.body.iterchildren():
        if isinstance(child, CT_P):
            for line in _extract_paragraph_rich_lines(Paragraph(child, doc)):
                yield line
        elif isinstance(child, CT_Tbl):
            tbl_block = _extract_table_block(Table(child, doc), doc)
            if tbl_block.rows:
                yield tbl_block


# ---------------------------------------------------------------------------
# Helpers for MCQ / Checkbox Parsing (preserved & enhanced)
# ---------------------------------------------------------------------------
def _slice_option_formats(
    line: RichLine,
    label_start: int,
    label_end: int,
    body_start: int,
    body_end: int,
    letter: str,
    starred: bool,
) -> ParsedOption:
    label_fmts = [
        line.char_formats[i]
        for i in range(label_start, min(label_end, len(line.char_formats)))
        if not line.text[i].isspace()
    ]
    body_fmts = [
        line.char_formats[i]
        for i in range(body_start, min(body_end, len(line.char_formats)))
        if not line.text[i].isspace()
    ]
    all_fmts = label_fmts + body_fmts

    label_bold = bool(label_fmts) and any(f.bold for f in label_fmts)
    body_bold = bool(body_fmts) and (
        sum(1 for f in body_fmts if f.bold) / len(body_fmts) >= 0.5
    )
    has_underline = any(f.underline for f in label_fmts) or (
        bool(body_fmts)
        and (sum(1 for f in body_fmts if f.underline) / len(body_fmts) >= 0.3)
    )
    has_colored = any(f.colored for f in label_fmts) or (
        bool(body_fmts)
        and (sum(1 for f in body_fmts if f.colored) / len(body_fmts) >= 0.3)
    )
    has_highlighted = any(f.highlighted for f in all_fmts)
    body_text = line.text[body_start:body_end].strip()

    return ParsedOption(
        letter=letter.upper(),
        text=body_text,
        starred=starred,
        label_bold=label_bold,
        body_bold=body_bold,
        underline=has_underline,
        colored=has_colored,
        highlighted=has_highlighted,
    )


def _split_options_on_line(line: RichLine, existing_count: int) -> list[ParsedOption]:
    text = line.text
    start_match = LINE_START_OPTION_RE.match(text)
    if not start_match:
        return []

    first_letter = start_match.group(2).upper()
    expected_first = chr(ord("A") + existing_count)

    if existing_count == 0 and first_letter != "A":
        return []
    if existing_count > 0 and first_letter != expected_first:
        return []

    matches = list(INLINE_OPTION_RE.finditer(text))
    valid_matches = []
    cur_expected_ord = ord(first_letter)
    for m in matches:
        ltr = m.group(2).upper()
        if ord(ltr) == cur_expected_ord:
            valid_matches.append(m)
            cur_expected_ord += 1

    if len(valid_matches) <= 1:
        loose_matches = list(INLINE_OPTION_LOOSE_RE.finditer(text))
        seq_loose = []
        cur_ord = ord(first_letter)
        for m in loose_matches:
            ltr = m.group(2).upper()
            if ord(ltr) == cur_ord:
                seq_loose.append(m)
                cur_ord += 1
        if len(seq_loose) >= 2:
            valid_matches = seq_loose

    if not valid_matches:
        star_flag = bool(start_match.group(1))
        label_start = start_match.start(2)
        label_end = start_match.end(3)
        body_start = start_match.start(4)
        body_end = len(text)
        opt = _slice_option_formats(
            line, label_start, label_end, body_start, body_end, first_letter, star_flag
        )
        return [opt] if opt.text else []

    parsed_opts: list[ParsedOption] = []
    for idx, m in enumerate(valid_matches):
        star_flag = bool(m.group(1))
        letter = m.group(2).upper()
        label_start = m.start(2)
        label_end = m.end(3)
        body_start = m.end()
        body_end = valid_matches[idx + 1].start() if idx + 1 < len(valid_matches) else len(text)
        opt = _slice_option_formats(
            line, label_start, label_end, body_start, body_end, letter, star_flag
        )
        if opt.text:
            parsed_opts.append(opt)

    return parsed_opts


def _parse_answer_key_letters(raw_answer: str, option_letters: list[str]) -> list[int]:
    letter_to_idx = {ltr.upper(): idx for idx, ltr in enumerate(option_letters)}
    tokens = re.findall(r"\b([A-Ha-h])\b", raw_answer)
    indices: list[int] = []
    for tok in tokens:
        idx = letter_to_idx.get(tok.upper())
        if idx is not None and idx not in indices:
            indices.append(idx)
    return sorted(indices)


def _detect_correct_indices(
    options: list[ParsedOption],
    answer_key_raw: str | None,
) -> tuple[list[int], str]:
    n = len(options)
    if n == 0:
        return [], "none"

    any_bold_flags = [opt.label_bold or opt.body_bold for opt in options]
    body_bold_flags = [opt.body_bold for opt in options]

    if all(any_bold_flags):
        if any(body_bold_flags) and not all(body_bold_flags):
            bold_hits = body_bold_flags
        else:
            bold_hits = [False] * n
    elif any(any_bold_flags):
        bold_hits = any_bold_flags
    else:
        bold_hits = [False] * n

    ul_flags = [opt.underline for opt in options]
    ul_hits = ul_flags if (any(ul_flags) and not all(ul_flags)) else [False] * n

    color_flags = [opt.colored for opt in options]
    color_hits = color_flags if (any(color_flags) and not all(color_flags)) else [False] * n

    hl_flags = [opt.highlighted for opt in options]
    hl_hits = hl_flags if (any(hl_flags) and not all(hl_flags)) else [False] * n

    format_correct = [
        idx
        for idx in range(n)
        if bold_hits[idx] or ul_hits[idx] or color_hits[idx] or hl_hits[idx]
    ]
    if format_correct:
        return sorted(format_correct), "format"

    star_correct = [idx for idx, opt in enumerate(options) if opt.starred]
    if star_correct:
        return sorted(star_correct), "asterisk"

    if answer_key_raw:
        key_correct = _parse_answer_key_letters(
            answer_key_raw, [opt.letter for opt in options]
        )
        if key_correct:
            return key_correct, "answer_key"

    return [], "none"


# ---------------------------------------------------------------------------
# Specialized Parsers for Dạng A, Dạng B, Dạng C, and MCQ/Checkbox
# ---------------------------------------------------------------------------
def _extract_distractor_tokens(lines: list[str], exclude_lower: set[str]) -> list[str]:
    """Split candidate distractor lines by Tab or >=2 spaces and exclude answers already used."""
    tokens: list[str] = []
    seen: set[str] = set()
    for raw_line in lines:
        cleaned_line = DISTRACTOR_PREFIX_RE.sub("", raw_line).strip()
        if not cleaned_line:
            continue
        parts = re.split(r"(?:\t+|\s{2,})", cleaned_line)
        for part in parts:
            val = part.strip().strip("•-–—").strip()
            if not val:
                continue
            key = val.lower()
            if key in exclude_lower or key in seen:
                continue
            seen.add(key)
            tokens.append(val)
    return tokens


def _is_mcq_options_table(tbl: TableBlock) -> bool:
    """Check if a Word table holds A./B./C./D. options rather than a 2-row answer grid."""
    all_cells = [c.strip() for row in tbl.rows for c in row if c.strip()]
    if len(all_cells) < 2:
        return False
    opt_like = sum(1 for c in all_cells if LINE_START_OPTION_RE.match(c))
    return opt_like >= 2


def _try_parse_drag_drop_chunk(
    stem_lines: list[str],
    items: list[RichLine | TableBlock],
    source_file: str,
) -> dict[str, Any] | None:
    """Dạng B: Kéo/Thả vào chỗ trống có placeholder ___(1)___ và bảng 2 hàng."""
    # Find a 2-row answer table inside items
    table_idx = None
    target_table: TableBlock | None = None
    for idx, item in enumerate(items):
        if isinstance(item, TableBlock) and len(item.rows) == 2 and not _is_mcq_options_table(item):
            row0 = item.rows[0]
            slot_matches = [TABLE_SLOT_NUM_RE.match(cell) for cell in row0]
            if any(slot_matches):
                table_idx = idx
                target_table = item
                break

    if target_table is None or table_idx is None:
        return None

    # Gather all text lines before the table (including stem_lines)
    pre_lines: list[str] = list(stem_lines)
    explanation_lines: list[str] = []
    in_explanation = False

    for idx, item in enumerate(items):
        if idx == table_idx:
            continue
        if isinstance(item, RichLine):
            txt = item.text.strip()
            if not txt:
                continue
            exp_m = EXPLANATION_RE.match(txt)
            if exp_m:
                in_explanation = True
                if exp_m.group(1).strip():
                    explanation_lines.append(exp_m.group(1).strip())
                continue
            if in_explanation:
                explanation_lines.append(txt)
                continue
            if idx < table_idx:
                pre_lines.append(txt)

    # Check placeholders ___(1)___ / _(1)_ in pre_lines
    placeholder_line_indices = [
        i for i, ln in enumerate(pre_lines) if DRAG_PLACEHOLDER_RE.search(ln)
    ]
    if not placeholder_line_indices:
        return None

    first_ph_idx = placeholder_line_indices[0]
    last_ph_idx = placeholder_line_indices[-1]

    intro_lines = pre_lines[:first_ph_idx]
    template_lines = pre_lines[first_ph_idx : last_ph_idx + 1]
    middle_lines = pre_lines[last_ph_idx + 1 :]

    raw_template = "\n".join(template_lines).strip()

    # Extract placeholder numbers from template in sorted numeric order
    found_nums: list[int] = []
    for m in DRAG_PLACEHOLDER_RE.finditer(raw_template):
        num = int(m.group(1) or m.group(2))
        if num not in found_nums:
            found_nums.append(num)
    found_nums.sort()
    num_to_zero_idx = {num: i for i, num in enumerate(found_nums)}

    def _replace_ph(match: re.Match) -> str:
        num = int(match.group(1) or match.group(2))
        return f"{{{{{num_to_zero_idx[num]}}}}}"

    converted_template = DRAG_PLACEHOLDER_RE.sub(_replace_ph, raw_template)

    # Map Row 1 slot numbers -> Row 2 answers
    row0, row1 = target_table.rows[0], target_table.rows[1]
    slot_map: dict[int, str] = {}
    col_count = min(len(row0), len(row1))
    for col_idx in range(col_count):
        m = TABLE_SLOT_NUM_RE.match(row0[col_idx])
        if m:
            slot_num = int(m.group(1))
            slot_map[slot_num] = row1[col_idx].strip()

    blanks = [slot_map.get(num, "") for num in found_nums]
    blanks_lower = {b.lower() for b in blanks if b}
    distractors = _extract_distractor_tokens(middle_lines, exclude_lower=blanks_lower)

    content = "\n".join(intro_lines).strip() or "Kéo thả các phương án thích hợp vào chỗ trống:"
    needs_review = len(blanks) == 0 or any(not b for b in blanks)

    return {
        "type": "drag_drop",
        "content": content,
        "time_limit": 0,
        "explanation": "\n".join(explanation_lines).strip(),
        "data_json": {
            "template": converted_template,
            "blanks": blanks,
            "distractors": distractors,
        },
        "needs_review": needs_review,
        "detection_method": "table_drag_drop" if not needs_review else "none",
        "source_file": source_file,
    }


def _is_1x2_fill_table(tbl: TableBlock) -> bool:
    """Check if a table is a 1-row x 2-column fill/drag-drop table (left cell has ___ blanks, right cell has answers)."""
    if len(tbl.rows) != 1 or len(tbl.rows[0]) != 2:
        return False
    if _is_mcq_options_table(tbl):
        return False
    left_cell = tbl.rows[0][0].strip()
    return bool(left_cell and TABLE_1X2_BLANK_RE.search(left_cell))


def _parse_1x2_right_answers(right_lines: list[str], blank_count: int) -> list[str]:
    """Extract answers from the right cell of a 1x2 fill-in-the-blank table.

    - 1 blank: preserve entire right cell intact (do NOT split on commas, e.g. 'Độc lập, tự do').
    - 2+ blanks: prefer exact line-per-blank if line count matches, otherwise split by ',' (or ';' / newline).
    """
    cleaned_lines = [
        _clean_cell_answer_line(ln)
        for ln in right_lines
        if _clean_cell_answer_line(ln)
    ]
    if blank_count <= 0:
        return []

    if blank_count == 1:
        full_answer = " ".join(cleaned_lines).strip()
        full_answer = RIGHT_ANSWER_NUM_PREFIX_RE.sub("", full_answer).strip()
        return [full_answer] if full_answer else [""]

    stripped_lines = [
        RIGHT_ANSWER_NUM_PREFIX_RE.sub("", ln).strip()
        for ln in cleaned_lines
        if RIGHT_ANSWER_NUM_PREFIX_RE.sub("", ln).strip()
    ]
    if len(stripped_lines) == blank_count:
        return stripped_lines

    # Split by comma first (e.g. "Cút, nhào" -> ["Cút", "nhào"])
    comma_parts: list[str] = []
    for ln in cleaned_lines:
        for part in ln.split(","):
            val = RIGHT_ANSWER_NUM_PREFIX_RE.sub("", part.strip()).strip()
            if val:
                comma_parts.append(val)

    if len(comma_parts) < blank_count:
        semi_parts: list[str] = []
        for ln in cleaned_lines:
            for part in re.split(r"[,;/]", ln):
                val = RIGHT_ANSWER_NUM_PREFIX_RE.sub("", part.strip()).strip()
                if val:
                    semi_parts.append(val)
        if len(semi_parts) > len(comma_parts):
            comma_parts = semi_parts

    if len(comma_parts) >= blank_count:
        return comma_parts[:blank_count]

    # Pad missing slots with "" so Preview flags needs_review instead of dropping the question
    return comma_parts + [""] * (blank_count - len(comma_parts))


def _try_parse_1x2_drag_drop_chunk(
    stem_lines: list[str],
    items: list[RichLine | TableBlock],
    source_file: str,
) -> dict[str, Any] | None:
    """Dạng B1b: Điền từ / Kéo thả dùng bảng 1 hàng x 2 cột (trái: câu có ___, phải: đáp án) + distractors phía trên."""
    table_idx = None
    target_table: TableBlock | None = None
    for idx, item in enumerate(items):
        if isinstance(item, TableBlock) and _is_1x2_fill_table(item):
            table_idx = idx
            target_table = item
            break

    if target_table is None or table_idx is None:
        return None

    pre_lines_from_items: list[str] = []
    explanation_lines: list[str] = []
    in_explanation = False

    for idx, item in enumerate(items):
        if idx == table_idx:
            continue
        if isinstance(item, RichLine):
            txt = item.text.strip()
            if not txt:
                continue
            exp_m = EXPLANATION_RE.match(txt)
            if exp_m:
                in_explanation = True
                if exp_m.group(1).strip():
                    explanation_lines.append(exp_m.group(1).strip())
                continue
            if in_explanation:
                explanation_lines.append(txt)
                continue
            if idx < table_idx:
                pre_lines_from_items.append(txt)

    left_lines = target_table.rows_lines[0][0] if target_table.rows_lines else [target_table.rows[0][0]]
    right_lines = target_table.rows_lines[0][1] if target_table.rows_lines else [target_table.rows[0][1]]
    raw_left = "\n".join(ln.strip() for ln in left_lines if ln.strip()).strip()

    blank_counter = 0

    def _replace_blank(_match: re.Match) -> str:
        nonlocal blank_counter
        token = f"{{{{{blank_counter}}}}}"
        blank_counter += 1
        return token

    converted_template = TABLE_1X2_BLANK_RE.sub(_replace_blank, raw_left).strip()
    if blank_counter == 0 or not converted_template:
        return None

    blanks = _parse_1x2_right_answers(right_lines, blank_counter)

    # Separate prompt lines from distractor lines located between "Câu X:" and the 1x2 table
    prompt_lines: list[str] = list(stem_lines)
    distractor_lines: list[str] = []

    for line_txt in pre_lines_from_items:
        has_multi_sep = bool(re.search(r"(?:\t|\s{2,})", line_txt))
        has_dist_prefix = bool(DISTRACTOR_PREFIX_RE.match(line_txt))
        if has_multi_sep or has_dist_prefix:
            distractor_lines.append(line_txt)
            continue

        if not prompt_lines:
            prompt_lines.append(line_txt)
        elif not distractor_lines and (
            line_txt.endswith((":", "?", "."))
            or bool(MATCH_KEYWORD_RE.search(line_txt))
            or bool(DRAG_ACTION_KEYWORD_RE.search(line_txt))
        ):
            prompt_lines.append(line_txt)
        else:
            distractor_lines.append(line_txt)

    exclude_lower = {b.lower() for b in blanks if b}
    distractors = _extract_distractor_tokens(distractor_lines, exclude_lower=exclude_lower)

    content = "\n".join(prompt_lines).strip() or "Kéo thả đáp án thích hợp vào chỗ trống:"
    needs_review = len(blanks) == 0 or any(not b for b in blanks)

    return {
        "type": "drag_drop",
        "content": content,
        "time_limit": 0,
        "explanation": "\n".join(explanation_lines).strip(),
        "data_json": {
            "template": converted_template,
            "blanks": blanks,
            "distractors": distractors,
        },
        "needs_review": needs_review,
        "detection_method": "table_drag_drop" if not needs_review else "none",
        "source_file": source_file,
    }


def _clean_cell_answer_line(raw: str) -> str:
    """Clean a single paragraph/line extracted from a table cell without merging multiple lines."""
    return CELL_BULLET_PREFIX_RE.sub("", (raw or "").strip()).strip()


def _try_parse_column_drag_drop_chunk(
    stem_lines: list[str],
    items: list[RichLine | TableBlock],
    source_file: str,
) -> dict[str, Any] | None:
    """Dạng B2: Kéo thả đáp án vào cột (bảng tiêu đề cột + nhiều dòng/đoạn đáp án trong mỗi ô).

    Activates when a non-MCQ, non-(1)/(2) table has:
      - At least one data cell containing multiple separate paragraphs/lines (>= 2 lines), OR
      - Multiple answer rows under the header row (>= 3 rows total), OR
      - Prompt explicitly mentions column/group drag-and-drop ('vào cột', 'phân loại', or 'kéo thả' without 'ghép'/'nối').
    Splits every paragraph and Shift+Enter line inside each cell into an independent draggable card.
    """
    table_idx = None
    target_table: TableBlock | None = None
    for idx, item in enumerate(items):
        if (
            isinstance(item, TableBlock)
            and len(item.rows) >= 2
            and not _is_mcq_options_table(item)
            and len(item.rows[0]) >= 2
        ):
            all_slot_nums = all(TABLE_SLOT_NUM_RE.match(c) for c in item.rows[0] if c.strip())
            if not all_slot_nums:
                table_idx = idx
                target_table = item
                break

    if target_table is None or table_idx is None:
        return None

    pre_lines: list[str] = list(stem_lines)
    explanation_lines: list[str] = []
    in_explanation = False

    for idx, item in enumerate(items):
        if idx == table_idx:
            continue
        if isinstance(item, RichLine):
            txt = item.text.strip()
            if not txt:
                continue
            exp_m = EXPLANATION_RE.match(txt)
            if exp_m:
                in_explanation = True
                if exp_m.group(1).strip():
                    explanation_lines.append(exp_m.group(1).strip())
                continue
            if in_explanation:
                explanation_lines.append(txt)
                continue
            if idx < table_idx:
                pre_lines.append(txt)

    combined_pre = "\n".join(pre_lines)
    if DRAG_PLACEHOLDER_RE.search(combined_pre):
        return None

    header_row = target_table.rows[0]
    data_rows_lines = target_table.rows_lines[1:]
    col_count = len(header_row)

    # Extract separate lines/paragraphs per column (NEVER join cell answers with spaces)
    has_multiline_cell = False
    columns_data: list[tuple[str, list[str]]] = []
    for col_idx in range(col_count):
        col_title = header_row[col_idx].strip()
        col_answers: list[str] = []
        for row_lines in data_rows_lines:
            if col_idx >= len(row_lines):
                continue
            cleaned_cell_items = [
                cleaned
                for raw_ln in row_lines[col_idx]
                if (cleaned := _clean_cell_answer_line(raw_ln))
            ]
            if len(cleaned_cell_items) >= 2:
                has_multiline_cell = True
            col_answers.extend(cleaned_cell_items)
        if col_title or col_answers:
            columns_data.append((col_title or f"Cột {col_idx + 1}", col_answers))

    has_multiple_data_rows = len(data_rows_lines) >= 2
    has_column_keyword = bool(COLUMN_DRAG_KEYWORD_RE.search(combined_pre)) or (
        bool(DRAG_ACTION_KEYWORD_RE.search(combined_pre))
        and not bool(PAIR_MATCH_VERB_RE.search(combined_pre))
    )

    # If single-row, single-line-per-cell AND prompt is a match-pairs question, let _try_parse_match_chunk handle it
    if not (has_multiline_cell or has_multiple_data_rows or has_column_keyword):
        return None

    blanks: list[str] = []
    groups: list[list[int]] = []
    template_blocks: list[str] = []
    has_empty_column = False

    for col_title, col_answers in columns_data:
        if not col_answers:
            has_empty_column = True
            continue
        col_indices: list[int] = []
        slot_lines: list[str] = []
        for ans in col_answers:
            blank_idx = len(blanks)
            blanks.append(ans)
            col_indices.append(blank_idx)
            slot_lines.append(f"• {{{{{blank_idx}}}}}")
        groups.append(col_indices)
        template_blocks.append(f"{col_title}:\n" + "\n".join(slot_lines))

    if len(blanks) == 0 or not template_blocks:
        return None

    # Separate question prompt lines vs optional distractor lines above the table
    prompt_lines: list[str] = []
    distractor_lines: list[str] = []
    if pre_lines:
        prompt_lines.append(pre_lines[0])
        for line_txt in pre_lines[1:]:
            has_multi_sep = bool(re.search(r"(?:\t|\s{2,})", line_txt))
            has_dist_prefix = bool(DISTRACTOR_PREFIX_RE.match(line_txt))
            looks_like_stem_continuation = (
                not has_multi_sep
                and not has_dist_prefix
                and not distractor_lines
                and (
                    line_txt.endswith((":", "?", "."))
                    or bool(MATCH_KEYWORD_RE.search(line_txt))
                    or bool(COLUMN_DRAG_KEYWORD_RE.search(line_txt))
                )
                and len(line_txt.split()) >= 5
            )
            if looks_like_stem_continuation:
                prompt_lines.append(line_txt)
            else:
                distractor_lines.append(line_txt)

    exclude_lower = {b.lower() for b in blanks} | {
        col_title.lower() for col_title, _ in columns_data if col_title
    }
    distractors = _extract_distractor_tokens(distractor_lines, exclude_lower=exclude_lower)

    content = "\n".join(prompt_lines).strip() or "Kéo thả các đáp án thích hợp vào từng cột:"
    template = "\n\n".join(template_blocks)
    needs_review = has_empty_column or any(not b for b in blanks)

    return {
        "type": "drag_drop",
        "content": content,
        "time_limit": 0,
        "explanation": "\n".join(explanation_lines).strip(),
        "data_json": {
            "template": template,
            "blanks": blanks,
            "distractors": distractors,
            "groups": groups,
        },
        "needs_review": needs_review,
        "detection_method": "table_drag_drop" if not needs_review else "none",
        "source_file": source_file,
    }


def _try_parse_match_chunk(
    stem_lines: list[str],
    items: list[RichLine | TableBlock],
    source_file: str,
) -> dict[str, Any] | None:
    """Dạng C: Kéo/Thả ghép cặp có bảng 2 hàng (hàng 1: left, hàng 2: right) + distractors."""
    table_idx = None
    target_table: TableBlock | None = None
    for idx, item in enumerate(items):
        if isinstance(item, TableBlock) and len(item.rows) == 2 and not _is_mcq_options_table(item):
            row0, row1 = item.rows[0], item.rows[1]
            # Must have at least 2 columns and NOT be a (1)/(2) drag-drop table
            if min(len(row0), len(row1)) >= 2:
                all_slot_nums = all(TABLE_SLOT_NUM_RE.match(c) for c in row0 if c.strip())
                if not all_slot_nums:
                    table_idx = idx
                    target_table = item
                    break

    if target_table is None or table_idx is None:
        return None

    pre_lines: list[str] = list(stem_lines)
    explanation_lines: list[str] = []
    in_explanation = False

    for idx, item in enumerate(items):
        if idx == table_idx:
            continue
        if isinstance(item, RichLine):
            txt = item.text.strip()
            if not txt:
                continue
            exp_m = EXPLANATION_RE.match(txt)
            if exp_m:
                in_explanation = True
                if exp_m.group(1).strip():
                    explanation_lines.append(exp_m.group(1).strip())
                continue
            if in_explanation:
                explanation_lines.append(txt)
                continue
            if idx < table_idx:
                pre_lines.append(txt)

    # Confirm it has no ___(1)___ placeholders
    combined_pre = "\n".join(pre_lines)
    if DRAG_PLACEHOLDER_RE.search(combined_pre):
        return None

    # Build pairs from 2-row table
    row0, row1 = target_table.rows[0], target_table.rows[1]
    pairs: list[dict[str, str]] = []
    has_missing_right = False
    for col_idx in range(min(len(row0), len(row1))):
        left = row0[col_idx].strip()
        right = row1[col_idx].strip()
        if not left and not right:
            continue
        if left and not right:
            has_missing_right = True
        pairs.append({"left": left, "right": right})

    if len(pairs) < 2:
        return None

    # Separate question prompt lines vs distractor lines located between prompt and table
    prompt_lines: list[str] = []
    distractor_lines: list[str] = []

    if pre_lines:
        # First line (Câu X: ...) is always part of the prompt
        prompt_lines.append(pre_lines[0])
        for line_txt in pre_lines[1:]:
            has_multi_sep = bool(re.search(r"(?:\t|\s{2,})", line_txt))
            has_dist_prefix = bool(DISTRACTOR_PREFIX_RE.match(line_txt))
            looks_like_stem_continuation = (
                not has_multi_sep
                and not has_dist_prefix
                and not distractor_lines
                and (
                    line_txt.endswith((":", "?", "."))
                    or bool(MATCH_KEYWORD_RE.search(line_txt))
                )
                and len(line_txt.split()) >= 5
            )
            if looks_like_stem_continuation:
                prompt_lines.append(line_txt)
            else:
                distractor_lines.append(line_txt)

    exclude_lower = {p["right"].lower() for p in pairs if p["right"]} | {
        p["left"].lower() for p in pairs if p["left"]
    }
    distractors = _extract_distractor_tokens(distractor_lines, exclude_lower=exclude_lower)

    content = "\n".join(prompt_lines).strip() or "Ghép các cặp tương ứng sau:"
    needs_review = has_missing_right or any(not p["left"] or not p["right"] for p in pairs)

    data_json: dict[str, Any] = {"pairs": pairs}
    if distractors:
        data_json["distractors"] = distractors

    return {
        "type": "match",
        "content": content,
        "time_limit": 0,
        "explanation": "\n".join(explanation_lines).strip(),
        "data_json": data_json,
        "needs_review": needs_review,
        "detection_method": "table_match" if not needs_review else "none",
        "source_file": source_file,
    }


def _try_parse_true_false_group_chunk(
    stem_lines: list[str],
    items: list[RichLine | TableBlock],
    source_file: str,
) -> dict[str, Any] | None:
    """Dạng A: Đúng/Sai nhiều phát biểu (1., 2., 3., 4. kèm dòng Đúng/Sai ngay dưới)."""
    lines: list[str] = list(stem_lines)
    for item in items:
        if isinstance(item, RichLine):
            lines.append(item.text.strip())
        elif isinstance(item, TableBlock):
            for fl in item.flat_lines:
                lines.append(fl.text.strip())

    # Quick check: must contain at least 1 standalone Đúng/Sai line.
    # Allow a./b./c./d. statement prefixes ONLY when paired with standalone Đúng/Sai lines.
    tf_line_count = sum(1 for ln in lines if TF_ANSWER_LINE_RE.match(ln))
    if tf_line_count == 0:
        return None

    intro_lines: list[str] = []
    statements: list[dict[str, Any]] = []
    explanation_lines: list[str] = []
    in_explanation = False

    for idx, ln in enumerate(lines):
        if not ln:
            continue

        exp_m = EXPLANATION_RE.match(ln)
        if exp_m:
            in_explanation = True
            if exp_m.group(1).strip():
                explanation_lines.append(exp_m.group(1).strip())
            continue

        if in_explanation:
            explanation_lines.append(ln)
            continue

        tf_m = TF_ANSWER_LINE_RE.match(ln)
        if tf_m and statements:
            val = tf_m.group(1).strip().lower()
            statements[-1]["answer"] = val == "đúng"
            continue

        stmt_m = NUMBERED_STATEMENT_RE.match(ln)
        if stmt_m:
            # If matched a letter like a./b., confirm it's part of a TF group (followed by Đúng/Sai or already collecting TF)
            is_letter = bool(stmt_m.group(2))
            next_ln = lines[idx + 1] if idx + 1 < len(lines) else ""
            if not is_letter or (next_ln and TF_ANSWER_LINE_RE.match(next_ln)) or statements:
                statements.append(
                    {
                        "text": stmt_m.group(3).strip(),
                        "answer": None,
                    }
                )
                continue

        # Support Word auto-numbered lists where literal "1. " isn't in run.text
        next_ln = lines[idx + 1] if idx + 1 < len(lines) else ""
        if next_ln and TF_ANSWER_LINE_RE.match(next_ln):
            statements.append({"text": ln, "answer": None})
            continue

        # Continuation line
        if statements and statements[-1]["answer"] is None:
            statements[-1]["text"] = f"{statements[-1]['text']} {ln}".strip()
        elif not statements:
            intro_lines.append(ln)

    if len(statements) == 0:
        return None

    needs_review = any(stmt["answer"] is None for stmt in statements)
    content = "\n".join(intro_lines).strip() or "Xác định các phát biểu sau Đúng hay Sai:"

    return {
        "type": "true_false_group",
        "content": content,
        "time_limit": 0,
        "explanation": "\n".join(explanation_lines).strip(),
        "data_json": {"statements": statements},
        "needs_review": needs_review,
        "detection_method": "true_false" if not needs_review else "none",
        "source_file": source_file,
    }


def _parse_mcq_chunk(
    stem_lines: list[str],
    items: list[RichLine | TableBlock],
    source_file: str,
) -> dict[str, Any] | None:
    """Original MCQ / Checkbox parser with run-level formatting & 2x2 table support."""
    content_lines = list(stem_lines)
    options: list[ParsedOption] = []
    answer_key: str | None = None
    explanation_lines: list[str] = []
    in_explanation = False

    # Flatten any tables (such as 2x2 MCQ option grids) into RichLines in order
    rich_lines: list[RichLine] = []
    for item in items:
        if isinstance(item, RichLine):
            rich_lines.append(item)
        elif isinstance(item, TableBlock):
            rich_lines.extend(item.flat_lines)

    for line in rich_lines:
        stripped = line.text.strip()
        if not stripped:
            continue

        ans_match = ANSWER_KEY_RE.match(stripped)
        if ans_match and options:
            answer_key = ans_match.group(1).strip()
            in_explanation = False
            continue

        exp_match = EXPLANATION_RE.match(stripped)
        if exp_match:
            exp_text = exp_match.group(1).strip()
            if exp_text:
                explanation_lines.append(exp_text)
            in_explanation = True
            continue

        if not in_explanation:
            opts_on_line = _split_options_on_line(line, len(options))
            if opts_on_line:
                options.extend(opts_on_line)
                continue

        if in_explanation:
            explanation_lines.append(stripped)
        elif options:
            last_opt = options[-1]
            cont_fmts = [
                line.char_formats[i]
                for i in range(len(line.text))
                if not line.text[i].isspace()
            ]
            merged_body_bold = last_opt.body_bold or (
                bool(cont_fmts)
                and sum(1 for f in cont_fmts if f.bold) / len(cont_fmts) >= 0.5
            )
            options[-1] = ParsedOption(
                letter=last_opt.letter,
                text=f"{last_opt.text} {stripped}".strip(),
                starred=last_opt.starred,
                label_bold=last_opt.label_bold,
                body_bold=merged_body_bold,
                underline=last_opt.underline or any(f.underline for f in cont_fmts),
                colored=last_opt.colored or any(f.colored for f in cont_fmts),
                highlighted=last_opt.highlighted or any(f.highlighted for f in cont_fmts),
            )
        else:
            content_lines.append(stripped)

    content = "\n".join(part for part in content_lines if part).strip()
    if not content or len(options) < 2:
        return None

    correct_indices, method = _detect_correct_indices(options, answer_key)
    needs_review = len(correct_indices) == 0
    q_type = "checkbox" if len(correct_indices) > 1 else "mcq"

    return {
        "type": q_type,
        "content": content,
        "time_limit": 0,
        "explanation": "\n".join(explanation_lines).strip(),
        "data_json": {
            "options": [opt.text for opt in options],
            "correct": correct_indices,
        },
        "needs_review": needs_review,
        "detection_method": method,
        "source_file": source_file,
    }


def _split_accepted_answers(raw_text: str) -> list[str]:
    """Split multi-answer strings by '/' or ';', strip outer whitespace, and deduplicate."""
    parts = re.split(r"\s*[/;]\s*", raw_text.strip())
    cleaned: list[str] = []
    seen: set[str] = set()
    for part in parts:
        val = part.strip()
        if not val:
            continue
        key = val.lower()
        if key not in seen:
            seen.add(key)
            cleaned.append(val)
    return cleaned


def _line_format_stats(line: RichLine) -> tuple[bool, bool, bool]:
    """Return (is_colored, is_highlighted, is_bold) over non-whitespace characters of a line."""
    fmts = [
        line.char_formats[i]
        for i in range(min(len(line.text), len(line.char_formats)))
        if not line.text[i].isspace()
    ]
    if not fmts:
        return False, False, False
    total = len(fmts)
    is_colored = (sum(1 for f in fmts if f.colored) / total) >= 0.5
    is_highlighted = (sum(1 for f in fmts if f.highlighted) / total) >= 0.5
    is_bold = (sum(1 for f in fmts if f.bold) / total) >= 0.6
    return is_colored, is_highlighted, is_bold


def _try_parse_fill_blank_chunk(
    stem_lines: list[str],
    stem_is_bold: bool,
    items: list[RichLine | TableBlock],
    source_file: str,
    header_kind: str = "cau",
) -> dict[str, Any] | None:
    """Dạng D: Nhập đáp án từ bàn phím (fill_blank).

    Runs only when chunk is NOT drag_drop, NOT match, NOT true_false_group, and NOT mcq/checkbox.
    Recognizes answer via:
      - Cách 1: Line starting with 'Đáp án:' or 'Trả lời:' (splits multiple by '/' or ';')
      - Cách 2: Paragraph below stem colored (e.g. red), highlighted, or bold (when stem isn't bold)
                and not standalone 'Đúng'/'Sai'.
    """
    # Must not contain a 2-row answer table
    if any(isinstance(it, TableBlock) and len(it.rows) == 2 for it in items):
        return None

    rich_lines: list[RichLine] = [it for it in items if isinstance(it, RichLine)]
    if not rich_lines:
        return None

    # Guard against A./B./C./D. options or Đúng/Sai groups
    if any(LINE_START_OPTION_RE.match(ln.text.strip()) for ln in rich_lines):
        return None
    if any(TF_ANSWER_LINE_RE.match(ln.text.strip()) for ln in rich_lines):
        return None

    content_lines: list[str] = list(stem_lines)
    explanation_lines: list[str] = []
    explicit_answers: list[str] = []
    formatted_answers: list[str] = []
    in_explanation = False

    # Pass 1: Separate Explanation and check Cách 1 (Đáp án: / Trả lời:)
    body_lines: list[RichLine] = []
    for ln in rich_lines:
        stripped = ln.text.strip()
        if not stripped:
            continue

        exp_m = EXPLANATION_RE.match(stripped)
        if exp_m:
            in_explanation = True
            if exp_m.group(1).strip():
                explanation_lines.append(exp_m.group(1).strip())
            continue

        if in_explanation:
            explanation_lines.append(stripped)
            continue

        ans_m = FILL_BLANK_ANSWER_RE.match(stripped)
        if ans_m:
            explicit_answers.extend(_split_accepted_answers(ans_m.group(1)))
            continue

        body_lines.append(ln)

    if explicit_answers:
        for ln in body_lines:
            content_lines.append(ln.text.strip())
        accepted = _split_accepted_answers(" ; ".join(explicit_answers))
        method = "fill_blank_key"
    else:
        # Cách 2: Detect formatted paragraph below stem (colored / highlighted / bold different from stem)
        # Guard: avoid turning lesson title banners like "BÀI 1: TỔNG QUAN" + a styled subtitle into a phantom fill_blank question
        joined_stem = " ".join(stem_lines).strip()
        if header_kind == "bai" and joined_stem and joined_stem == joined_stem.upper() and "?" not in joined_stem:
            return None

        for ln in body_lines:
            stripped = ln.text.strip()
            if _is_skippable_chrome_line(stripped) or _is_section_or_end_boundary(stripped):
                continue
            is_colored, is_highlighted, is_bold = _line_format_stats(ln)
            is_distinct = is_colored or is_highlighted or (is_bold and not stem_is_bold)
            if is_distinct and (content_lines or formatted_answers):
                formatted_answers.extend(_split_accepted_answers(stripped))
            else:
                content_lines.append(stripped)

        if not formatted_answers:
            return None
        accepted = _split_accepted_answers(" ; ".join(formatted_answers))
        method = "fill_blank_format"

    content = "\n".join(part for part in content_lines if part).strip()
    if not content or not accepted:
        return None

    return {
        "type": "fill_blank",
        "content": content,
        "time_limit": 0,
        "explanation": "\n".join(explanation_lines).strip(),
        "data_json": {
            "accepted_answers": accepted,
            "case_sensitive": False,
        },
        "needs_review": False,
        "detection_method": method,
        "source_file": source_file,
    }


def _finalize_chunk(chunk: dict[str, Any], source_file: str) -> dict[str, Any] | None:
    stem_lines: list[str] = chunk["stem_lines"]
    stem_is_bold: bool = bool(chunk.get("stem_is_bold", False))
    header_kind: str = str(chunk.get("header_kind", "cau"))
    items: list[RichLine | TableBlock] = chunk["items"]

    # Priority 1: Dạng B (drag_drop with ___(1)___ + 2-row table)
    parsed = _try_parse_drag_drop_chunk(stem_lines, items, source_file)
    if parsed is not None:
        return parsed

    # Priority 2: Dạng B1b (1-row x 2-col table: left cell with ___ blanks, right cell with answer(s) + distractors above)
    parsed = _try_parse_1x2_drag_drop_chunk(stem_lines, items, source_file)
    if parsed is not None:
        return parsed

    # Priority 3: Dạng B2 (drag_drop into columns with multi-line/multi-paragraph table cells)
    parsed = _try_parse_column_drag_drop_chunk(stem_lines, items, source_file)
    if parsed is not None:
        return parsed

    # Priority 4: Dạng C (match with 2-row table + optional distractors)
    parsed = _try_parse_match_chunk(stem_lines, items, source_file)
    if parsed is not None:
        return parsed

    # Priority 5: Dạng A (true_false_group with 1., 2., 3., 4. + Đúng/Sai lines)
    parsed = _try_parse_true_false_group_chunk(stem_lines, items, source_file)
    if parsed is not None:
        return parsed

    # Priority 6: Standard MCQ / Checkbox (A. B. C. D. + formatting/fallback)
    parsed = _parse_mcq_chunk(stem_lines, items, source_file)
    if parsed is not None:
        return parsed

    # Priority 7: Dạng D (fill_blank via Đáp án:/Trả lời: or formatted answer paragraph)
    return _try_parse_fill_blank_chunk(stem_lines, stem_is_bold, items, source_file, header_kind=header_kind)


def _chunk_looks_ready_for_bare_number_split(chunk: dict[str, Any], next_item: RichLine | TableBlock | None) -> bool:
    """Decide whether a bare '1.' / '2.' line starts a new question vs a statement inside current chunk."""
    # If the very next line is Đúng/Sai, this bare numbered line is definitely a statement!
    if isinstance(next_item, RichLine) and TF_ANSWER_LINE_RE.match(next_item.text.strip()):
        return False

    # Count MCQ options or tables already collected in current chunk
    mcq_opt_count = 0
    has_answer_table = False
    has_tf_answer = False
    has_fill_answer = False

    for item in chunk["items"]:
        if isinstance(item, TableBlock):
            if _is_mcq_options_table(item):
                mcq_opt_count += sum(
                    1 for row in item.rows for cell in row if LINE_START_OPTION_RE.match(cell.strip())
                )
            elif len(item.rows) >= 2 or _is_1x2_fill_table(item):
                has_answer_table = True
        elif isinstance(item, RichLine):
            stripped = item.text.strip()
            if TF_ANSWER_LINE_RE.match(stripped):
                has_tf_answer = True
            elif FILL_BLANK_ANSWER_RE.match(stripped):
                has_fill_answer = True
            else:
                opts = _split_options_on_line(item, mcq_opt_count)
                if opts:
                    mcq_opt_count += len(opts)

    if mcq_opt_count >= 2 or has_answer_table or has_fill_answer:
        return True
    if has_tf_answer:
        # Inside a true_false_group, only split if next item is NOT a statement/Đúng/Sai
        return False
    return False


def _is_valid_finalized_question(question: dict[str, Any] | None) -> bool:
    """Strict final guard: never emit empty or structurally incomplete phantom questions."""
    if not isinstance(question, dict):
        return False
    content = str(question.get("content", "")).strip()
    if not content:
        return False

    q_type = question.get("type")
    data = question.get("data_json")
    if not isinstance(data, dict):
        return False

    if q_type in ("mcq", "checkbox"):
        opts = data.get("options")
        return isinstance(opts, list) and len([o for o in opts if str(o).strip()]) >= 2
    if q_type == "true_false_group":
        stmts = data.get("statements")
        return isinstance(stmts, list) and len([s for s in stmts if isinstance(s, dict) and str(s.get("text", "")).strip()]) >= 1
    if q_type == "drag_drop":
        return bool(str(data.get("template", "")).strip()) and isinstance(data.get("blanks"), list) and len(data["blanks"]) >= 1
    if q_type == "match":
        pairs = data.get("pairs")
        return isinstance(pairs, list) and len(pairs) >= 2
    if q_type == "fill_blank":
        accepted = data.get("accepted_answers")
        return isinstance(accepted, list) and any(str(a).strip() for a in accepted)
    if q_type == "reorder":
        items = data.get("items")
        return isinstance(items, list) and len([it for it in items if str(it).strip()]) >= 2
    return False


def parse_docx_bytes(filename: str, content_bytes: bytes) -> list[dict[str, Any]]:
    """Parse a .docx binary stream into structured quiz questions strictly from document content (no AI)."""
    doc = Document(io.BytesIO(content_bytes))
    doc_items = list(_iter_doc_items(doc))

    chunks: list[dict[str, Any]] = []
    current_chunk: dict[str, Any] | None = None

    for idx, item in enumerate(doc_items):
        if isinstance(item, RichLine):
            stripped = item.text.strip()
            if not stripped:
                continue

            # Skip headers, footers, page numbers, dividers, and metadata banners
            if _is_skippable_chrome_line(stripped):
                continue

            # Section headings, '--- HẾT ---', and document-level notes end the previous question cleanly
            if _is_section_or_end_boundary(stripped):
                if current_chunk is not None:
                    chunks.append(current_chunk)
                    current_chunk = None
                continue

            q_match = QUESTION_HEADER_RE.match(stripped)
            if q_match:
                has_keyword = bool(q_match.group(1))
                stem = (
                    q_match.group(2) if has_keyword else (q_match.group(4) or "")
                ).strip()

                # Ignore bare numbered section/note lines like "1. Ghi chú: ..." or "1. Phần trắc nghiệm"
                if not has_keyword and (
                    _is_skippable_chrome_line(stem) or _is_section_or_end_boundary(stem)
                ):
                    if current_chunk is not None:
                        chunks.append(current_chunk)
                        current_chunk = None
                    continue

                next_item = doc_items[idx + 1] if idx + 1 < len(doc_items) else None
                should_start_new = (
                    current_chunk is None
                    or has_keyword
                    or _chunk_looks_ready_for_bare_number_split(current_chunk, next_item)
                )
                if should_start_new:
                    if current_chunk is not None:
                        chunks.append(current_chunk)
                    _, _, stem_bold = _line_format_stats(item)
                    low_prefix = stripped.lower()
                    header_kind = (
                        "bai"
                        if low_prefix.startswith(("bài", "bai"))
                        else ("cau" if has_keyword else "number")
                    )
                    current_chunk = {
                        "stem_lines": [stem] if stem else [],
                        "stem_is_bold": stem_bold,
                        "header_kind": header_kind,
                        "items": [],
                    }
                    continue

        if current_chunk is not None:
            current_chunk["items"].append(item)

    if current_chunk is not None:
        chunks.append(current_chunk)

    parsed_questions: list[dict[str, Any]] = []
    for chunk in chunks:
        finalized = _finalize_chunk(chunk, filename)
        if _is_valid_finalized_question(finalized):
            parsed_questions.append(finalized)

    return parsed_questions
