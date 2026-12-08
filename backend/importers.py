import csv
import io
import json
from typing import Any

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill
from pydantic import ValidationError

from schemas import QuestionCreate


TEMPLATE_HEADERS = [
    "type",
    "content",
    "time_limit",
    "explanation",
    "options",
    "correct",
    "extra",
    "data_json",
]

TEMPLATE_SAMPLE_ROWS = [
    [
        "mcq",
        "Ngôn ngữ nào sau đây chạy trực tiếp trên trình duyệt Web?",
        25,
        "JavaScript là ngôn ngữ lập trình tiêu chuẩn chạy trực tiếp trong trình duyệt.",
        "Python|JavaScript|C++|Rust",
        "1",
        "",
        "",
    ],
    [
        "checkbox",
        "Chọn các hệ quản trị cơ sở dữ liệu quan hệ (RDBMS):",
        35,
        "PostgreSQL và SQLite là RDBMS; MongoDB và Redis là NoSQL.",
        "PostgreSQL|MongoDB|SQLite|Redis",
        "0,2",
        "",
        "",
    ],
    [
        "fill_blank",
        "Từ viết tắt của Cascading Style Sheets là gì?",
        20,
        "CSS là viết tắt của Cascading Style Sheets.",
        "CSS|Cascading Style Sheets",
        "false",
        "",
        "",
    ],
    [
        "match",
        "Nối mỗi công cụ với vai trò chính trong phát triển Web:",
        45,
        "HTML tạo cấu trúc, CSS tạo kiểu dáng, SQL truy vấn dữ liệu.",
        "HTML::Cấu trúc trang Web|CSS::Định dạng giao diện|SQL::Truy vấn cơ sở dữ liệu",
        "",
        "",
        "",
    ],
    [
        "reorder",
        "Sắp xếp các bước triển khai một tính năng phần mềm theo trình tự chuẩn:",
        40,
        "Quy trình chuẩn gồm phân tích yêu cầu, phát triển mã nguồn, kiểm thử rồi phát hành.",
        "Phân tích yêu cầu|Lập trình tính năng|Kiểm thử chất lượng|Phát hành sản phẩm",
        "",
        "",
        "",
    ],
    [
        "drag_drop",
        "Hoàn thành câu về kiến trúc Client-Server:",
        35,
        "Trình duyệt đóng vai trò Client gửi yêu cầu tới Server.",
        "Trình duyệt đóng vai trò {{0}} gửi yêu cầu đến {{1}} để nhận dữ liệu.",
        "Client|Server",
        "Router|Compiler",
        "",
    ],
]

GUIDE_ROWS = [
    ["Cột", "Ý nghĩa & Cách điền"],
    [
        "type",
        "Loại câu hỏi: mcq | checkbox | fill_blank | match | reorder | drag_drop",
    ],
    ["content", "Nội dung đề bài câu hỏi (bắt buộc)."],
    ["time_limit", "Thời gian giới hạn tính bằng giây (0 = Không giới hạn, hoặc 1 đến 3600; mặc định 0)."],
    ["explanation", "Giải thích đáp án (tùy chọn)."],
    [
        "options",
        "mcq/checkbox: các đáp án phân tách bằng '|'.\n"
        "fill_blank: các đáp án chấp nhận phân tách bằng '|'.\n"
        "match: các cặp Trái::Phải phân tách bằng '|'.\n"
        "reorder: các bước theo ĐÚNG THỨ TỰ phân tách bằng '|'.\n"
        "drag_drop: câu mẫu chứa {{0}}, {{1}}...",
    ],
    [
        "correct",
        "mcq/checkbox: chỉ mục đáp án đúng bắt đầu từ 0 (vd: 0 hoặc 0,2) hoặc chữ cái (vd: A hoặc A,C).\n"
        "fill_blank: true hoặc false cho phân biệt hoa/thường (case_sensitive).\n"
        "drag_drop: đáp án đúng cho các ô trống phân tách bằng '|'.",
    ],
    [
        "extra",
        "drag_drop: các từ gây nhiễu (distractors) phân tách bằng '|' (tùy chọn).",
    ],
    [
        "data_json",
        "Tùy chọn nâng cao: nếu điền JSON hợp lệ vào cột này, hệ thống sẽ dùng trực tiếp data_json thay cho 3 cột options/correct/extra.",
    ],
]


def build_template_excel_bytes() -> bytes:
    wb = Workbook()

    ws = wb.active
    ws.title = "Questions"
    ws.append(TEMPLATE_HEADERS)

    header_fill = PatternFill(start_color="4F46E5", end_color="4F46E5", fill_type="solid")
    header_font = Font(color="FFFFFF", bold=True, size=11)

    for col_idx in range(1, len(TEMPLATE_HEADERS) + 1):
        cell = ws.cell(row=1, column=col_idx)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center")

    for row in TEMPLATE_SAMPLE_ROWS:
        ws.append(row)

    column_widths = [14, 46, 12, 42, 48, 18, 22, 24]
    for col_idx, width in enumerate(column_widths, start=1):
        col_letter = ws.cell(row=1, column=col_idx).column_letter
        ws.column_dimensions[col_letter].width = width

    for row_idx in range(2, ws.max_row + 1):
        for col_idx in range(1, len(TEMPLATE_HEADERS) + 1):
            ws.cell(row=row_idx, column=col_idx).alignment = Alignment(
                vertical="top", wrap_text=True
            )

    guide_ws = wb.create_sheet(title="HuongDan")
    for row_idx, row in enumerate(GUIDE_ROWS, start=1):
        guide_ws.append(row)
        if row_idx == 1:
            for col_idx in (1, 2):
                cell = guide_ws.cell(row=1, column=col_idx)
                cell.fill = header_fill
                cell.font = header_font
        else:
            guide_ws.cell(row=row_idx, column=1).font = Font(bold=True)
            guide_ws.cell(row=row_idx, column=2).alignment = Alignment(wrap_text=True)

    guide_ws.column_dimensions["A"].width = 16
    guide_ws.column_dimensions["B"].width = 86

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return buf.getvalue()


def _split_pipe(value: str) -> list[str]:
    return [part.strip() for part in value.split("|") if part.strip()]


def _parse_bool(value: str) -> bool:
    return value.strip().lower() in {"true", "1", "yes", "y", "có", "co"}


def _parse_correct_indices(raw_value: str) -> list[int]:
    tokens = [tok.strip() for tok in raw_value.replace(";", ",").replace("|", ",").split(",") if tok.strip()]
    indices: list[int] = []
    for tok in tokens:
        if tok.isdigit():
            indices.append(int(tok))
        elif len(tok) == 1 and tok.isalpha():
            indices.append(ord(tok.upper()) - ord("A"))
        else:
            raise ValueError(f"Giá trị đáp án đúng '{tok}' không hợp lệ (dùng số 0,1,2... hoặc chữ A,B,C...).")
    return indices


def _parse_match_pairs(raw_options: str) -> list[dict[str, str]]:
    pairs: list[dict[str, str]] = []
    for item in _split_pipe(raw_options):
        if "::" in item:
            left, right = item.split("::", 1)
        elif "->" in item:
            left, right = item.split("->", 1)
        elif "=" in item:
            left, right = item.split("=", 1)
        else:
            raise ValueError(
                f"Cặp nối '{item}' thiếu dấu phân cách '::' (ví dụ: Trái::Phải)."
            )
        pairs.append({"left": left.strip(), "right": right.strip()})
    return pairs


def _build_question_from_row(row_dict: dict[str, Any]) -> QuestionCreate:
    normalized = {
        str(k).strip().lower(): ("" if v is None else str(v).strip())
        for k, v in row_dict.items()
        if k is not None and str(k).strip()
    }

    q_type = (normalized.get("type") or "mcq").lower()
    content = normalized.get("content") or ""
    raw_time = normalized.get("time_limit")
    if raw_time is None or raw_time == "":
        raw_time = "0"
    explanation = normalized.get("explanation") or ""

    try:
        time_limit = int(float(raw_time))
    except ValueError as exc:
        raise ValueError(f"time_limit '{raw_time}' phải là số nguyên.") from exc

    raw_data_json = normalized.get("data_json") or ""
    if raw_data_json:
        try:
            data_json = json.loads(raw_data_json)
        except json.JSONDecodeError as exc:
            raise ValueError(f"Cột data_json không phải JSON hợp lệ: {exc.msg}") from exc
    else:
        raw_options = normalized.get("options") or ""
        raw_correct = normalized.get("correct") or ""
        raw_extra = normalized.get("extra") or ""

        if q_type in ("mcq", "checkbox"):
            options = _split_pipe(raw_options)
            correct = _parse_correct_indices(raw_correct)
            data_json = {"options": options, "correct": correct}
        elif q_type == "fill_blank":
            accepted = _split_pipe(raw_options)
            case_sensitive = _parse_bool(raw_correct) if raw_correct else False
            data_json = {
                "accepted_answers": accepted,
                "case_sensitive": case_sensitive,
            }
        elif q_type == "match":
            data_json = {"pairs": _parse_match_pairs(raw_options)}
        elif q_type == "reorder":
            data_json = {"items": _split_pipe(raw_options)}
        elif q_type == "drag_drop":
            template = raw_options
            blanks = _split_pipe(raw_correct)
            distractors = _split_pipe(raw_extra) if raw_extra else []
            data_json = {
                "template": template,
                "blanks": blanks,
                "distractors": distractors,
            }
        else:
            raise ValueError(f"Loại câu hỏi '{q_type}' không được hỗ trợ.")

    return QuestionCreate(
        type=q_type,
        content=content,
        time_limit=time_limit,
        explanation=explanation,
        data_json=data_json,
    )


def _format_validation_error(err: ValidationError) -> str:
    messages: list[str] = []
    for item in err.errors():
        msg = str(item.get("msg", "Dữ liệu không hợp lệ"))
        msg = msg.replace("Value error, ", "")
        messages.append(msg)
    return "; ".join(messages)


def _is_noise_or_note_row(row_dict: dict[str, Any]) -> bool:
    """Ignore completely blank, separator, or footer note/summary rows that contain no question content."""
    normalized = {
        str(k).strip().lower(): ("" if v is None else str(v).strip())
        for k, v in row_dict.items()
        if k is not None and str(k).strip()
    }
    if not any(normalized.values()):
        return True

    content = normalized.get("content") or ""
    if content:
        return False

    non_empty_vals = [v for v in normalized.values() if v]
    first_val = non_empty_vals[0].lower()
    if first_val.startswith(("#", "---", "===", "___", "ghi chú", "lưu ý", "chú ý", "tổng", "hết", "trang ")):
        return True
    return False


def parse_excel_or_csv(filename: str, content: bytes) -> tuple[list[QuestionCreate], list[str]]:
    lower_name = (filename or "").lower()
    raw_rows: list[tuple[int, dict[str, Any]]] = []

    if lower_name.endswith(".xlsx"):
        wb = load_workbook(io.BytesIO(content), data_only=True)
        ws = wb["Questions"] if "Questions" in wb.sheetnames else wb.active
        all_rows = list(ws.iter_rows(values_only=True))
        if not all_rows:
            return [], ["File Excel trống, không có dòng tiêu đề."]
        headers = [str(cell).strip() if cell is not None else "" for cell in all_rows[0]]
        for row_num, values in enumerate(all_rows[1:], start=2):
            if not any(v is not None and str(v).strip() for v in values):
                continue
            row_dict = {
                headers[i]: values[i] if i < len(values) else None
                for i in range(len(headers))
                if headers[i]
            }
            if _is_noise_or_note_row(row_dict):
                continue
            raw_rows.append((row_num, row_dict))

    elif lower_name.endswith(".csv"):
        decoded: str | None = None
        for encoding in ("utf-8-sig", "utf-8", "cp1258", "latin-1"):
            try:
                decoded = content.decode(encoding)
                break
            except UnicodeDecodeError:
                continue
        if decoded is None or not decoded.strip():
            return [], ["File CSV trống hoặc không thể giải mã ký tự."]

        sample = decoded[:4096]
        try:
            dialect = csv.Sniffer().sniff(sample, delimiters=",;\t")
        except csv.Error:
            dialect = csv.excel

        reader = csv.DictReader(io.StringIO(decoded), dialect=dialect)
        if not reader.fieldnames:
            return [], ["File CSV không có dòng tiêu đề."]
        for row_num, row_dict in enumerate(reader, start=2):
            if _is_noise_or_note_row(row_dict):
                continue
            raw_rows.append((row_num, row_dict))
    else:
        return [], ["Chỉ hỗ trợ file định dạng .xlsx hoặc .csv."]

    valid_questions: list[QuestionCreate] = []
    errors: list[str] = []

    for row_num, row_dict in raw_rows:
        try:
            valid_questions.append(_build_question_from_row(row_dict))
        except ValidationError as err:
            errors.append(f"Dòng {row_num}: {_format_validation_error(err)}")
        except ValueError as err:
            errors.append(f"Dòng {row_num}: {err}")

    return valid_questions, errors
