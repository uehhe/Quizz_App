import re
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

QUESTION_TYPES = (
    "mcq",
    "checkbox",
    "fill_blank",
    "match",
    "reorder",
    "drag_drop",
    "true_false_group",
)
QuestionTypeLiteral = Literal[
    "mcq",
    "checkbox",
    "fill_blank",
    "match",
    "reorder",
    "drag_drop",
    "true_false_group",
]

PLACEHOLDER_PATTERN = re.compile(r"\{\{(\d+)\}\}")


class QuizSettings(BaseModel):
    shuffle_questions: bool = False
    shuffle_options: bool = False
    show_answer_mode: Literal["instant", "end"] = "instant"


class QuestionBase(BaseModel):
    type: QuestionTypeLiteral = "mcq"
    content: str = Field(..., min_length=1)
    time_limit: int = Field(default=0, ge=0, le=3600)
    explanation: str = ""
    data_json: dict[str, Any]

    @model_validator(mode="after")
    def validate_question_data(self):
        self.content = self.content.strip()
        if not self.content:
            raise ValueError("Nội dung câu hỏi không được để trống.")

        data = self.data_json if isinstance(self.data_json, dict) else {}

        if self.type in ("mcq", "checkbox"):
            options = data.get("options")
            correct = data.get("correct")

            if not isinstance(options, list) or len(options) < 2:
                raise ValueError("Câu hỏi phải có ít nhất 2 phương án trả lời.")

            cleaned_options: list[str] = []
            for idx, opt in enumerate(options):
                if not isinstance(opt, str) or not opt.strip():
                    raise ValueError(f"Đáp án thứ {idx + 1} không được để trống.")
                cleaned_options.append(opt.strip())

            if not isinstance(correct, list) or len(correct) == 0:
                raise ValueError("Phải chọn ít nhất 1 đáp án đúng.")

            if any(not isinstance(i, int) or isinstance(i, bool) for i in correct):
                raise ValueError("Danh sách chỉ mục đáp án đúng phải là số nguyên.")

            unique_correct = sorted(set(correct))
            if any(i < 0 or i >= len(cleaned_options) for i in unique_correct):
                raise ValueError("Chỉ mục đáp án đúng nằm ngoài phạm vi danh sách đáp án.")

            if self.type == "mcq" and len(unique_correct) != 1:
                raise ValueError(
                    "Câu hỏi trắc nghiệm 1 đáp án (mcq) chỉ được chọn đúng 1 đáp án đúng."
                )

            self.data_json = {
                "options": cleaned_options,
                "correct": unique_correct,
            }
            return self

        if self.type == "fill_blank":
            accepted = data.get("accepted_answers")
            case_sensitive = bool(data.get("case_sensitive", False))

            if not isinstance(accepted, list) or len(accepted) == 0:
                raise ValueError("Câu hỏi điền chỗ trống phải có ít nhất 1 đáp án được chấp nhận.")

            cleaned_answers: list[str] = []
            seen: set[str] = set()
            for ans in accepted:
                if not isinstance(ans, str):
                    continue
                trimmed = ans.strip()
                if trimmed and trimmed not in seen:
                    seen.add(trimmed)
                    cleaned_answers.append(trimmed)

            if not cleaned_answers:
                raise ValueError("Các đáp án chấp nhận không được để trống.")

            self.data_json = {
                "accepted_answers": cleaned_answers,
                "case_sensitive": case_sensitive,
            }
            return self

        if self.type == "match":
            pairs = data.get("pairs")
            if not isinstance(pairs, list) or len(pairs) < 2:
                raise ValueError("Câu hỏi nối cặp phải có ít nhất 2 cặp tương ứng.")

            cleaned_pairs: list[dict[str, str]] = []
            for idx, pair in enumerate(pairs):
                if not isinstance(pair, dict):
                    raise ValueError(f"Cặp thứ {idx + 1} không đúng định dạng.")
                left = str(pair.get("left", "")).strip()
                right = str(pair.get("right", "")).strip()
                if not left or not right:
                    raise ValueError(f"Cặp thứ {idx + 1} phải có đủ cả vế trái và vế phải.")
                cleaned_pairs.append({"left": left, "right": right})

            cleaned_distractors: list[str] = []
            raw_distractors = data.get("distractors", [])
            if isinstance(raw_distractors, list):
                right_lower = {p["right"].lower() for p in cleaned_pairs}
                seen_dist: set[str] = set()
                for item in raw_distractors:
                    if isinstance(item, str) and item.strip():
                        val = item.strip()
                        key = val.lower()
                        if key not in right_lower and key not in seen_dist:
                            seen_dist.add(key)
                            cleaned_distractors.append(val)

            result_match: dict[str, Any] = {"pairs": cleaned_pairs}
            if cleaned_distractors:
                result_match["distractors"] = cleaned_distractors
            self.data_json = result_match
            return self

        if self.type == "reorder":
            items = data.get("items")
            if not isinstance(items, list) or len(items) < 2:
                raise ValueError("Câu hỏi sắp xếp thứ tự phải có ít nhất 2 mục.")

            cleaned_items: list[str] = []
            for idx, item in enumerate(items):
                if not isinstance(item, str) or not item.strip():
                    raise ValueError(f"Mục thứ {idx + 1} không được để trống.")
                cleaned_items.append(item.strip())

            self.data_json = {"items": cleaned_items}
            return self

        if self.type == "drag_drop":
            template = str(data.get("template", "")).strip()
            blanks = data.get("blanks")
            distractors = data.get("distractors", [])

            if not template:
                raise ValueError("Câu hỏi kéo thả vào chỗ trống phải có nội dung mẫu (template).")

            if not isinstance(blanks, list) or len(blanks) == 0:
                raise ValueError("Phải có ít nhất 1 đáp án cho ô trống (blanks).")

            cleaned_blanks: list[str] = []
            for idx, blank in enumerate(blanks):
                if not isinstance(blank, str) or not blank.strip():
                    raise ValueError(f"Đáp án cho ô trống {{{{{idx}}}}} không được để trống.")
                cleaned_blanks.append(blank.strip())

            found_indices = {int(m) for m in PLACEHOLDER_PATTERN.findall(template)}
            expected_indices = set(range(len(cleaned_blanks)))
            if found_indices != expected_indices:
                expected_str = ", ".join(f"{{{{{i}}}}}" for i in range(len(cleaned_blanks)))
                raise ValueError(
                    f"Template phải chứa đúng các vị trí {expected_str} tương ứng với danh sách blanks."
                )

            cleaned_distractors: list[str] = []
            if isinstance(distractors, list):
                for item in distractors:
                    if isinstance(item, str) and item.strip():
                        cleaned_distractors.append(item.strip())

            cleaned_groups: list[list[int]] = []
            raw_groups = data.get("groups")
            if isinstance(raw_groups, list):
                used_indices: set[int] = set()
                valid_groups = True
                for grp in raw_groups:
                    if not isinstance(grp, list) or len(grp) == 0:
                        valid_groups = False
                        break
                    cleaned_grp: list[int] = []
                    for idx_val in grp:
                        if (
                            not isinstance(idx_val, int)
                            or isinstance(idx_val, bool)
                            or idx_val < 0
                            or idx_val >= len(cleaned_blanks)
                            or idx_val in used_indices
                        ):
                            valid_groups = False
                            break
                        used_indices.add(idx_val)
                        cleaned_grp.append(idx_val)
                    if not valid_groups:
                        break
                    cleaned_groups.append(cleaned_grp)
                if not valid_groups:
                    cleaned_groups = []

            result_drag: dict[str, Any] = {
                "template": template,
                "blanks": cleaned_blanks,
                "distractors": cleaned_distractors,
            }
            if cleaned_groups:
                result_drag["groups"] = cleaned_groups

            self.data_json = result_drag
            return self

        if self.type == "true_false_group":
            statements = data.get("statements")
            if not isinstance(statements, list) or len(statements) == 0:
                raise ValueError("Câu hỏi Đúng/Sai nhiều phát biểu phải có ít nhất 1 phát biểu.")

            cleaned_statements: list[dict[str, Any]] = []
            for idx, item in enumerate(statements):
                if not isinstance(item, dict):
                    raise ValueError(f"Phát biểu thứ {idx + 1} không đúng định dạng.")
                text = str(item.get("text", "")).strip()
                answer = item.get("answer")
                if not text:
                    raise ValueError(f"Nội dung phát biểu thứ {idx + 1} không được để trống.")
                if not isinstance(answer, bool):
                    raise ValueError(
                        f"Phát biểu thứ {idx + 1} phải được chọn đáp án Đúng hoặc Sai."
                    )
                cleaned_statements.append({"text": text, "answer": answer})

            self.data_json = {"statements": cleaned_statements}
            return self

        raise ValueError(f"Loại câu hỏi không được hỗ trợ: {self.type}")


class QuestionCreate(QuestionBase):
    pass


class QuestionUpdate(QuestionBase):
    pass


class QuestionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    quiz_id: int
    type: str
    content: str
    time_limit: int
    explanation: str
    data_json: dict[str, Any]


class QuizCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=255)
    description: str = ""
    settings_json: QuizSettings = Field(default_factory=QuizSettings)

    @model_validator(mode="after")
    def strip_title(self):
        self.title = self.title.strip()
        if not self.title:
            raise ValueError("Tên bộ đề không được để trống.")
        return self


class QuizUpdate(BaseModel):
    title: str = Field(..., min_length=1, max_length=255)
    description: str = ""
    settings_json: QuizSettings = Field(default_factory=QuizSettings)

    @model_validator(mode="after")
    def strip_title(self):
        self.title = self.title.strip()
        if not self.title:
            raise ValueError("Tên bộ đề không được để trống.")
        return self


class QuizSummaryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    description: str
    settings_json: QuizSettings
    created_at: datetime
    question_count: int = 0
    attempt_count: int = 0


class QuizDetailOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    description: str
    settings_json: QuizSettings
    created_at: datetime
    questions: list[QuestionOut] = Field(default_factory=list)


class AttemptAnswerCreate(BaseModel):
    question_id: int
    user_answer_json: Any
    is_correct: bool
    time_spent_seconds: float = Field(default=0.0, ge=0.0)


class AttemptAnswerOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    attempt_id: int
    question_id: int
    user_answer_json: Any
    is_correct: bool
    time_spent_seconds: float


class AttemptCreate(BaseModel):
    quiz_id: int
    started_at: datetime
    finished_at: datetime
    score: int | None = Field(default=None, ge=0)
    total_questions: int | None = Field(default=None, ge=0)
    accuracy_rate: float | None = Field(default=None, ge=0.0, le=100.0)
    attempt_answers: list[AttemptAnswerCreate] = Field(default_factory=list)


class AttemptOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    quiz_id: int
    started_at: datetime
    finished_at: datetime
    score: int
    total_questions: int
    accuracy_rate: float
    attempt_answers: list[AttemptAnswerOut] = Field(default_factory=list)


class ExcelImportResultOut(BaseModel):
    imported_count: int
    skipped_count: int
    errors: list[str] = Field(default_factory=list)
    questions: list[QuestionOut] = Field(default_factory=list)


class AIGenerateResponseOut(BaseModel):
    suggested_title: str
    suggested_description: str
    extracted_chars: int
    model_used: str
    questions: list[QuestionCreate] = Field(default_factory=list)


class ReportScorePointOut(BaseModel):
    attempt_id: int
    quiz_id: int
    quiz_title: str
    finished_at: datetime
    score: int
    total_questions: int
    accuracy_rate: float
    avg_time_seconds: float


class HardestQuestionOut(BaseModel):
    question_id: int
    quiz_id: int
    quiz_title: str
    type: str
    content: str
    total_attempts: int
    correct_count: int
    wrong_count: int
    wrong_rate: float
    avg_time_seconds: float


class ReportQuizOptionOut(BaseModel):
    id: int
    title: str
    attempt_count: int
    avg_accuracy_rate: float


class ReportResponseOut(BaseModel):
    scope: Literal["overview", "quiz"]
    quiz_id: int | None = None
    quiz_title: str | None = None
    total_attempts: int
    total_answers: int
    total_correct_answers: int
    total_wrong_answers: int
    overall_accuracy_rate: float
    average_score_rate: float
    avg_time_per_question_seconds: float
    score_trend: list[ReportScorePointOut] = Field(default_factory=list)
    hardest_questions: list[HardestQuestionOut] = Field(default_factory=list)
    quizzes: list[ReportQuizOptionOut] = Field(default_factory=list)


class DocxPreviewQuestionOut(BaseModel):
    type: QuestionTypeLiteral = "mcq"
    content: str
    time_limit: int = 0
    explanation: str = ""
    data_json: dict[str, Any]
    needs_review: bool = False
    detection_method: str = "none"
    source_file: str = ""


class DocxFileSummaryOut(BaseModel):
    filename: str
    question_count: int
    needs_review_count: int


class DocxPreviewResponseOut(BaseModel):
    total_files: int
    total_questions: int
    needs_review_count: int
    file_summaries: list[DocxFileSummaryOut] = Field(default_factory=list)
    questions: list[DocxPreviewQuestionOut] = Field(default_factory=list)


class DocxImportSaveRequest(BaseModel):
    quiz_id: int | None = None
    title: str | None = Field(default=None, max_length=255)
    description: str = ""
    settings_json: QuizSettings = Field(default_factory=QuizSettings)
    questions: list[QuestionCreate] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_target_and_questions(self):
        if self.quiz_id is None:
            cleaned_title = (self.title or "").strip()
            if not cleaned_title:
                raise ValueError("Vui lòng nhập tên bộ đề mới hoặc chọn bộ đề cần thêm câu hỏi.")
            self.title = cleaned_title
        if not self.questions:
            raise ValueError("Danh sách câu hỏi cần lưu không được rỗng.")
        return self


class DocxImportSaveResponseOut(BaseModel):
    quiz_id: int
    title: str
    created_new_quiz: bool
    imported_count: int
    questions: list[QuestionOut] = Field(default_factory=list)
