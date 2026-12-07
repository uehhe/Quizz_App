import io
import json
import os
import re
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from pydantic import ValidationError

from schemas import QUESTION_TYPES, QuestionCreate

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")
load_dotenv(BASE_DIR.parent / ".env")

MAX_EXTRACTED_CHARS = 60000
PREFERRED_MODELS = ("gemini-2.5-flash", "gemini-2.0-flash")

TYPE_SCHEMA_DESCRIPTIONS = {
    "mcq": (
        '- "mcq" (Trắc nghiệm 1 đáp án đúng): '
        'data_json = {"options": ["Đáp án A", "Đáp án B", "Đáp án C", "Đáp án D"], "correct": [0]} '
        "(chính xác 1 chỉ mục nguyên 0-based trong correct)"
    ),
    "checkbox": (
        '- "checkbox" (Chọn nhiều đáp án đúng): '
        'data_json = {"options": ["A", "B", "C", "D"], "correct": [0, 2]} '
        "(từ 2 chỉ mục nguyên 0-based trở lên trong correct)"
    ),
    "fill_blank": (
        '- "fill_blank" (Điền vào chỗ trống): '
        'data_json = {"accepted_answers": ["đáp án ngắn gọn", "từ đồng nghĩa"], "case_sensitive": false}'
    ),
    "match": (
        '- "match" (Nối cặp tương ứng): '
        'data_json = {"pairs": [{"left": "Khái niệm 1", "right": "Định nghĩa 1"}, {"left": "Khái niệm 2", "right": "Định nghĩa 2"}, {"left": "Khái niệm 3", "right": "Định nghĩa 3"}]}'
    ),
    "reorder": (
        '- "reorder" (Sắp xếp thứ tự đúng): '
        'data_json = {"items": ["Bước 1", "Bước 2", "Bước 3", "Bước 4"]} '
        "(mảng items phải được liệt kê theo ĐÚNG THỨ TỰ CHUẨN)"
    ),
    "drag_drop": (
        '- "drag_drop" (Kéo thả từ vào chỗ trống): '
        'data_json = {"template": "Nội dung câu có {{0}} và {{1}}.", "blanks": ["từ đúng 0", "từ đúng 1"], "distractors": ["từ gây nhiễu 1", "từ gây nhiễu 2"]} '
        "(các placeholder {{0}}, {{1}} trong template phải khớp chính xác số lượng phần tử của blanks)"
    ),
    "true_false_group": (
        '- "true_false_group" (Đúng/Sai nhiều phát biểu): '
        'data_json = {"statements": [{"text": "Phát biểu 1...", "answer": true}, {"text": "Phát biểu 2...", "answer": false}]} '
        "(mỗi câu gồm 3-4 phát biểu với answer là boolean true/false)"
    ),
}


def extract_text_from_file(filename: str, content: bytes) -> str:
    lower_name = (filename or "").lower()

    if lower_name.endswith(".pdf"):
        import pymupdf

        parts: list[str] = []
        with pymupdf.open(stream=content, filetype="pdf") as doc:
            for page in doc:
                text = page.get_text("text")
                if text and text.strip():
                    parts.append(text.strip())
        return "\n\n".join(parts).strip()

    if lower_name.endswith(".docx"):
        from docx import Document

        doc = Document(io.BytesIO(content))
        parts = [p.text.strip() for p in doc.paragraphs if p.text and p.text.strip()]
        for table in doc.tables:
            for row in table.rows:
                row_vals = [cell.text.strip() for cell in row.cells if cell.text.strip()]
                if row_vals:
                    parts.append(" | ".join(row_vals))
        return "\n".join(parts).strip()

    if lower_name.endswith(".pptx"):
        from pptx import Presentation

        prs = Presentation(io.BytesIO(content))
        parts: list[str] = []
        for idx, slide in enumerate(prs.slides, start=1):
            slide_texts: list[str] = []
            for shape in slide.shapes:
                if getattr(shape, "has_text_frame", False) and shape.text_frame:
                    txt = shape.text_frame.text.strip()
                    if txt:
                        slide_texts.append(txt)
                if getattr(shape, "has_table", False) and shape.table:
                    for row in shape.table.rows:
                        row_vals = [c.text.strip() for c in row.cells if c.text.strip()]
                        if row_vals:
                            slide_texts.append(" | ".join(row_vals))
            if slide_texts:
                parts.append(f"[Slide {idx}]\n" + "\n".join(slide_texts))
        return "\n\n".join(parts).strip()

    if lower_name.endswith((".txt", ".md", ".csv")):
        for encoding in ("utf-8-sig", "utf-8", "cp1258", "latin-1"):
            try:
                return content.decode(encoding).strip()
            except UnicodeDecodeError:
                continue
        return ""

    raise ValueError(
        "Định dạng file không được hỗ trợ. Vui lòng chọn file .pdf, .docx, .pptx, .txt hoặc .md."
    )


def _strip_code_fences(raw_text: str) -> str:
    cleaned = raw_text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    return cleaned.strip()


def _sanitize_question_dict(raw_q: dict[str, Any]) -> dict[str, Any]:
    q_type = str(raw_q.get("type", "mcq")).strip().lower()
    content = str(raw_q.get("content", "")).strip()
    explanation = str(raw_q.get("explanation", "") or "").strip()

    try:
        time_limit = int(raw_q.get("time_limit", 0))
    except (TypeError, ValueError):
        time_limit = 0
    if time_limit <= 0:
        time_limit = 0
    else:
        time_limit = max(5, min(3600, time_limit))

    data = raw_q.get("data_json")
    if not isinstance(data, dict):
        data = {}

    if q_type in ("mcq", "checkbox"):
        options = [str(o).strip() for o in (data.get("options") or []) if str(o).strip()]
        raw_correct = data.get("correct") or []
        if not isinstance(raw_correct, list):
            raw_correct = [raw_correct]
        correct: list[int] = []
        for idx in raw_correct:
            if isinstance(idx, int) and not isinstance(idx, bool):
                correct.append(idx)
            elif isinstance(idx, str) and idx.strip().isdigit():
                correct.append(int(idx.strip()))
        correct = sorted({i for i in correct if 0 <= i < len(options)})
        if not correct and options:
            correct = [0]
        if q_type == "mcq" and len(correct) > 1:
            correct = [correct[0]]
        data = {"options": options, "correct": correct}

    elif q_type == "fill_blank":
        accepted = data.get("accepted_answers") or []
        if isinstance(accepted, str):
            accepted = [accepted]
        data = {
            "accepted_answers": [str(a).strip() for a in accepted if str(a).strip()],
            "case_sensitive": bool(data.get("case_sensitive", False)),
        }

    elif q_type == "match":
        pairs = data.get("pairs") or []
        cleaned_pairs = []
        for p in pairs:
            if isinstance(p, dict):
                left = str(p.get("left", "")).strip()
                right = str(p.get("right", "")).strip()
                if left and right:
                    cleaned_pairs.append({"left": left, "right": right})
        data = {"pairs": cleaned_pairs}

    elif q_type == "reorder":
        items = data.get("items") or []
        data = {"items": [str(i).strip() for i in items if str(i).strip()]}

    elif q_type == "drag_drop":
        template = str(data.get("template", "")).strip()
        blanks = [str(b).strip() for b in (data.get("blanks") or []) if str(b).strip()]
        distractors = [
            str(d).strip() for d in (data.get("distractors") or []) if str(d).strip()
        ]
        data = {
            "template": template,
            "blanks": blanks,
            "distractors": distractors,
        }

    elif q_type == "true_false_group":
        raw_stmts = data.get("statements") or []
        cleaned_stmts = []
        for s in raw_stmts:
            if isinstance(s, dict):
                txt = str(s.get("text", "")).strip()
                ans = s.get("answer")
                if txt and isinstance(ans, bool):
                    cleaned_stmts.append({"text": txt, "answer": ans})
        data = {"statements": cleaned_stmts}

    return {
        "type": q_type,
        "content": content,
        "time_limit": time_limit,
        "explanation": explanation,
        "data_json": data,
    }


def generate_questions_with_gemini(
    source_text: str,
    num_questions: int,
    question_types: list[str],
    api_key: str | None = None,
) -> dict[str, Any]:
    resolved_key = (api_key or "").strip() or os.getenv("GEMINI_API_KEY", "").strip()
    if not resolved_key:
        raise ValueError(
            "Thiếu Gemini API Key. Vui lòng nhập API Key trên giao diện hoặc thiết lập biến GEMINI_API_KEY trong file backend/.env."
        )

    cleaned_source = (source_text or "").strip()
    if len(cleaned_source) < 20:
        raise ValueError(
            "Nội dung tài liệu quá ngắn (cần ít nhất 20 ký tự) để AI có thể tạo câu hỏi chất lượng."
        )

    truncated_source = cleaned_source[:MAX_EXTRACTED_CHARS]
    valid_types = [t for t in question_types if t in QUESTION_TYPES]
    if not valid_types:
        valid_types = ["mcq", "checkbox"]

    schema_instructions = "\n".join(TYPE_SCHEMA_DESCRIPTIONS[t] for t in valid_types)

    prompt = f"""Bạn là chuyên gia biên soạn đề thi trắc nghiệm giáo dục.
Hãy đọc kỹ nội dung tài liệu bên dưới và tạo chính xác {num_questions} câu hỏi chất lượng cao bằng tiếng Việt (hoặc theo ngôn ngữ chính của tài liệu nếu tài liệu hoàn toàn bằng tiếng Anh).

CHỈ sử dụng các dạng câu hỏi sau: {", ".join(valid_types)} (phân bổ đều các dạng đã chọn nếu số câu hỏi cho phép).

YÊU CẦU CẤU TRÚC JSON CHÍNH XÁC CHO TỪNG DẠNG:
{schema_instructions}

Trả về DUY NHẤT một JSON object hợp lệ với cấu trúc:
{{
  "suggested_title": "Tiêu đề ngắn gọn cho bộ đề",
  "suggested_description": "Mô tả ngắn 1-2 câu về nội dung bộ đề",
  "questions": [
    {{
      "type": "một trong các dạng đã chọn",
      "content": "Nội dung câu hỏi rõ ràng",
      "time_limit": 30,
      "explanation": "Giải thích ngắn gọn, chính xác lý do đáp án đúng dựa trên tài liệu",
      "data_json": {{ ... }}
    }}
  ]
}}

Quy tắc quan trọng:
- Không bịa kiến thức ngoài tài liệu.
- Với "drag_drop": mọi placeholder {{{{0}}}}, {{{{1}}}}... trong template phải liên tiếp từ 0 và khớp đúng độ dài mảng blanks.
- Với "mcq": chỉ đúng 1 chỉ mục trong correct.
- Với "checkbox": chọn tối thiểu 2 đáp án đúng khi có thể.
- Chỉ trả về JSON thuần, không bọc markdown.

NỘI DUNG TÀI LIỆU:
\"\"\"
{truncated_source}
\"\"\"
"""

    from google import genai
    from google.genai import types as genai_types

    client = genai.Client(api_key=resolved_key)
    response = None
    model_used = PREFERRED_MODELS[0]
    last_error: Exception | None = None

    for candidate_model in PREFERRED_MODELS:
        try:
            response = client.models.generate_content(
                model=candidate_model,
                contents=prompt,
                config=genai_types.GenerateContentConfig(
                    response_mime_type="application/json",
                    temperature=0.4,
                ),
            )
            model_used = candidate_model
            break
        except Exception as exc:
            last_error = exc
            msg = str(exc).lower()
            if "not found" in msg or "404" in msg or "not supported" in msg:
                continue
            raise

    if response is None:
        raise RuntimeError(f"Không thể gọi Gemini API: {last_error}")

    raw_output = getattr(response, "text", None) or ""
    if not raw_output.strip():
        raise RuntimeError("Gemini trả về nội dung rỗng. Vui lòng thử lại.")

    try:
        parsed = json.loads(_strip_code_fences(raw_output))
    except json.JSONDecodeError as exc:
        raise RuntimeError(f"AI trả về JSON không hợp lệ: {exc.msg}") from exc

    if isinstance(parsed, list):
        raw_questions = parsed
        suggested_title = "Bộ đề tạo bởi AI"
        suggested_description = "Bộ câu hỏi được trích xuất và tạo tự động bằng Gemini AI."
    elif isinstance(parsed, dict):
        raw_questions = parsed.get("questions") or []
        suggested_title = str(parsed.get("suggested_title") or "Bộ đề tạo bởi AI").strip()
        suggested_description = str(
            parsed.get("suggested_description")
            or "Bộ câu hỏi được trích xuất và tạo tự động bằng Gemini AI."
        ).strip()
    else:
        raise RuntimeError("Định dạng phản hồi của AI không đúng cấu trúc mong đợi.")

    validated_questions: list[QuestionCreate] = []
    for item in raw_questions:
        if not isinstance(item, dict):
            continue
        sanitized = _sanitize_question_dict(item)
        try:
            validated_questions.append(QuestionCreate(**sanitized))
        except ValidationError:
            continue

    if not validated_questions:
        raise RuntimeError(
            "AI không tạo được câu hỏi hợp lệ theo định dạng yêu cầu. Vui lòng thử lại hoặc bổ sung thêm nội dung nguồn."
        )

    return {
        "suggested_title": suggested_title[:255],
        "suggested_description": suggested_description,
        "extracted_chars": len(cleaned_source),
        "model_used": model_used,
        "questions": validated_questions,
    }
