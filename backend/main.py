import hmac
import io
import json
import os
import re
from contextlib import asynccontextmanager
from pathlib import Path

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Form, HTTPException, Request, Response, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from sqlalchemy import func
from sqlalchemy.orm import Session, selectinload

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")
load_dotenv(BASE_DIR.parent / ".env")

from ai_generator import extract_text_from_file, generate_questions_with_gemini
from database import Base, SessionLocal, engine, get_db
from docx_parser import parse_docx_bytes
from importers import build_template_excel_bytes, parse_excel_or_csv
from models import Attempt, AttemptAnswer, Question, Quiz
from reports import build_report
from schemas import (
    AIGenerateResponseOut,
    AttemptCreate,
    AttemptOut,
    DocxFileSummaryOut,
    DocxImportSaveRequest,
    DocxImportSaveResponseOut,
    DocxPreviewResponseOut,
    ExcelImportResultOut,
    QuestionCreate,
    QuestionOut,
    QuestionUpdate,
    QuizCreate,
    QuizDetailOut,
    QuizSummaryOut,
    QuizUpdate,
    ReportResponseOut,
)
from seed import seed_database


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_database(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title="Personal Quiz App API",
    version="2.0.0",
    lifespan=lifespan,
)

PROTECTED_WRITE_METHODS = {"POST", "PUT", "DELETE", "PATCH"}


@app.middleware("http")
async def passcode_guard_middleware(request: Request, call_next):
    expected_passcode = os.getenv("APP_PASSCODE", "").strip()
    if (
        expected_passcode
        and request.method in PROTECTED_WRITE_METHODS
        and request.url.path.startswith("/api")
    ):
        provided = (request.headers.get("X-App-Passcode") or "").strip()
        if not provided or not hmac.compare_digest(provided, expected_passcode):
            return JSONResponse(
                status_code=status.HTTP_401_UNAUTHORIZED,
                content={
                    "detail": "Mã PIN (Access Code) không đúng hoặc chưa được cung cấp.",
                },
            )
    return await call_next(request)


def _parse_allowed_origins() -> list[str]:
    raw = os.getenv("ALLOWED_ORIGINS", "*").strip()
    if not raw or raw == "*":
        return ["*"]
    origins = [origin.strip().rstrip("/") for origin in raw.split(",") if origin.strip()]
    return origins or ["*"]


ALLOWED_ORIGINS = _parse_allowed_origins()

# Register CORSMiddleware AFTER passcode middleware so CORS wraps outermost
# and even HTTP 401 responses always include Access-Control-Allow-Origin.
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=False if ALLOWED_ORIGINS == ["*"] else True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)


@app.get("/api/health")
def health_check():
    return {"status": "ok"}


@app.post("/api/auth/verify-passcode")
def verify_passcode():
    return {"status": "ok"}


@app.get("/api/quizzes", response_model=list[QuizSummaryOut])
def list_quizzes(db: Session = Depends(get_db)):
    quizzes = db.query(Quiz).order_by(Quiz.created_at.desc(), Quiz.id.desc()).all()

    question_counts = dict(
        db.query(Question.quiz_id, func.count(Question.id))
        .group_by(Question.quiz_id)
        .all()
    )
    attempt_counts = dict(
        db.query(Attempt.quiz_id, func.count(Attempt.id))
        .group_by(Attempt.quiz_id)
        .all()
    )

    result: list[QuizSummaryOut] = []
    for quiz in quizzes:
        result.append(
            QuizSummaryOut(
                id=quiz.id,
                title=quiz.title,
                description=quiz.description,
                settings_json=quiz.settings_json,
                created_at=quiz.created_at,
                question_count=question_counts.get(quiz.id, 0),
                attempt_count=attempt_counts.get(quiz.id, 0),
            )
        )
    return result


@app.post("/api/quizzes", response_model=QuizDetailOut, status_code=status.HTTP_201_CREATED)
def create_quiz(payload: QuizCreate, db: Session = Depends(get_db)):
    quiz = Quiz(
        title=payload.title,
        description=payload.description,
        settings_json=payload.settings_json.model_dump(),
    )
    db.add(quiz)
    db.commit()
    db.refresh(quiz)
    return quiz


@app.get("/api/quizzes/{quiz_id}", response_model=QuizDetailOut)
def get_quiz(quiz_id: int, db: Session = Depends(get_db)):
    quiz = (
        db.query(Quiz)
        .options(selectinload(Quiz.questions))
        .filter(Quiz.id == quiz_id)
        .first()
    )
    if not quiz:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy bộ đề.",
        )
    return quiz


@app.put("/api/quizzes/{quiz_id}", response_model=QuizDetailOut)
def update_quiz(quiz_id: int, payload: QuizUpdate, db: Session = Depends(get_db)):
    quiz = (
        db.query(Quiz)
        .options(selectinload(Quiz.questions))
        .filter(Quiz.id == quiz_id)
        .first()
    )
    if not quiz:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy bộ đề.",
        )

    quiz.title = payload.title
    quiz.description = payload.description
    quiz.settings_json = payload.settings_json.model_dump()
    db.commit()
    db.refresh(quiz)
    return quiz


@app.delete("/api/quizzes/{quiz_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_quiz(quiz_id: int, db: Session = Depends(get_db)):
    quiz = db.query(Quiz).filter(Quiz.id == quiz_id).first()
    if not quiz:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy bộ đề.",
        )
    db.delete(quiz)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@app.post(
    "/api/quizzes/{quiz_id}/questions",
    response_model=QuestionOut,
    status_code=status.HTTP_201_CREATED,
)
def create_question(
    quiz_id: int,
    payload: QuestionCreate,
    db: Session = Depends(get_db),
):
    quiz = db.query(Quiz).filter(Quiz.id == quiz_id).first()
    if not quiz:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy bộ đề.",
        )

    question = Question(
        quiz_id=quiz_id,
        type=payload.type,
        content=payload.content,
        time_limit=payload.time_limit,
        explanation=payload.explanation,
        data_json=payload.data_json,
    )
    db.add(question)
    db.commit()
    db.refresh(question)
    return question


@app.post(
    "/api/quizzes/{quiz_id}/questions/bulk",
    response_model=list[QuestionOut],
    status_code=status.HTTP_201_CREATED,
)
def create_questions_bulk(
    quiz_id: int,
    payload: list[QuestionCreate],
    db: Session = Depends(get_db),
):
    quiz = db.query(Quiz).filter(Quiz.id == quiz_id).first()
    if not quiz:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy bộ đề.",
        )

    created: list[Question] = []
    for item in payload:
        q = Question(
            quiz_id=quiz_id,
            type=item.type,
            content=item.content,
            time_limit=item.time_limit,
            explanation=item.explanation,
            data_json=item.data_json,
        )
        db.add(q)
        created.append(q)

    db.commit()
    for q in created:
        db.refresh(q)
    return created


@app.put("/api/questions/{question_id}", response_model=QuestionOut)
def update_question(
    question_id: int,
    payload: QuestionUpdate,
    db: Session = Depends(get_db),
):
    question = db.query(Question).filter(Question.id == question_id).first()
    if not question:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy câu hỏi.",
        )

    question.type = payload.type
    question.content = payload.content
    question.time_limit = payload.time_limit
    question.explanation = payload.explanation
    question.data_json = payload.data_json
    db.commit()
    db.refresh(question)
    return question


@app.delete("/api/questions/{question_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_question(question_id: int, db: Session = Depends(get_db)):
    question = db.query(Question).filter(Question.id == question_id).first()
    if not question:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy câu hỏi.",
        )
    db.delete(question)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@app.post("/api/attempts", response_model=AttemptOut, status_code=status.HTTP_201_CREATED)
def create_attempt(payload: AttemptCreate, db: Session = Depends(get_db)):
    quiz = (
        db.query(Quiz)
        .options(selectinload(Quiz.questions))
        .filter(Quiz.id == payload.quiz_id)
        .first()
    )
    if not quiz:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy bộ đề.",
        )

    valid_question_ids = {q.id for q in quiz.questions}
    for ans in payload.attempt_answers:
        if ans.question_id not in valid_question_ids:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Câu hỏi ID {ans.question_id} không thuộc bộ đề này.",
            )

    computed_score = sum(1 for ans in payload.attempt_answers if ans.is_correct)
    total_questions = (
        payload.total_questions
        if payload.total_questions is not None and payload.total_questions > 0
        else len(payload.attempt_answers)
    )
    score = payload.score if payload.score is not None else computed_score
    accuracy_rate = (
        payload.accuracy_rate
        if payload.accuracy_rate is not None
        else (round((score / total_questions) * 100, 2) if total_questions > 0 else 0.0)
    )

    attempt = Attempt(
        quiz_id=payload.quiz_id,
        started_at=payload.started_at,
        finished_at=payload.finished_at,
        score=score,
        total_questions=total_questions,
        accuracy_rate=accuracy_rate,
    )
    db.add(attempt)
    db.flush()

    for ans in payload.attempt_answers:
        db.add(
            AttemptAnswer(
                attempt_id=attempt.id,
                question_id=ans.question_id,
                user_answer_json=ans.user_answer_json,
                is_correct=ans.is_correct,
                time_spent_seconds=ans.time_spent_seconds,
            )
        )

    db.commit()

    saved_attempt = (
        db.query(Attempt)
        .options(selectinload(Attempt.attempt_answers))
        .filter(Attempt.id == attempt.id)
        .first()
    )
    return saved_attempt


@app.get("/api/quizzes/{quiz_id}/attempts", response_model=list[AttemptOut])
def list_quiz_attempts(quiz_id: int, db: Session = Depends(get_db)):
    quiz = db.query(Quiz).filter(Quiz.id == quiz_id).first()
    if not quiz:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy bộ đề.",
        )
    return (
        db.query(Attempt)
        .options(selectinload(Attempt.attempt_answers))
        .filter(Attempt.quiz_id == quiz_id)
        .order_by(Attempt.finished_at.desc(), Attempt.id.desc())
        .all()
    )


# ---------------------------------------------------------------------------
# Excel / CSV Template & Import
# ---------------------------------------------------------------------------
@app.get("/api/template-excel")
def download_excel_template():
    content = build_template_excel_bytes()
    return StreamingResponse(
        io.BytesIO(content),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": 'attachment; filename="quiz_template.xlsx"',
        },
    )


@app.post(
    "/api/quizzes/{quiz_id}/import-excel",
    response_model=ExcelImportResultOut,
    status_code=status.HTTP_201_CREATED,
)
async def import_questions_from_excel(
    quiz_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    quiz = db.query(Quiz).filter(Quiz.id == quiz_id).first()
    if not quiz:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy bộ đề.",
        )

    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File tải lên trống.",
        )

    valid_questions, errors = parse_excel_or_csv(file.filename or "", raw_bytes)
    if not valid_questions:
        detail_msg = (
            "Không có câu hỏi hợp lệ nào được nhập. " + " | ".join(errors[:5])
            if errors
            else "File không chứa dữ liệu câu hỏi."
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=detail_msg,
        )

    created_models: list[Question] = []
    for item in valid_questions:
        q = Question(
            quiz_id=quiz_id,
            type=item.type,
            content=item.content,
            time_limit=item.time_limit,
            explanation=item.explanation,
            data_json=item.data_json,
        )
        db.add(q)
        created_models.append(q)

    db.flush()
    if quiz.description:
        total_in_quiz = db.query(func.count(Question.id)).filter(Question.quiz_id == quiz.id).scalar() or 0
        quiz.description = _sync_auto_docx_description(quiz.description, int(total_in_quiz))

    db.commit()
    for q in created_models:
        db.refresh(q)

    return ExcelImportResultOut(
        imported_count=len(created_models),
        skipped_count=len(errors),
        errors=errors,
        questions=created_models,
    )


# ---------------------------------------------------------------------------
# Direct Word (.docx) Multi-File Parser & Import (No AI)
# ---------------------------------------------------------------------------
@app.post("/api/import/docx-preview", response_model=DocxPreviewResponseOut)
async def preview_docx_import(
    files: list[UploadFile] = File(...),
):
    if not files:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Vui lòng chọn ít nhất một file Word (.docx).",
        )

    all_questions: list[dict] = []
    file_summaries: list[DocxFileSummaryOut] = []

    for upload in files:
        filename = upload.filename or "untitled.docx"
        if not filename.lower().endswith(".docx"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"File '{filename}' không đúng định dạng .docx.",
            )

        raw_bytes = await upload.read()
        if not raw_bytes:
            file_summaries.append(
                DocxFileSummaryOut(
                    filename=filename,
                    question_count=0,
                    needs_review_count=0,
                )
            )
            continue

        try:
            parsed = parse_docx_bytes(filename, raw_bytes)
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Không thể đọc file Word '{filename}': {exc}",
            ) from exc

        file_review_cnt = sum(1 for q in parsed if q.get("needs_review"))
        file_summaries.append(
            DocxFileSummaryOut(
                filename=filename,
                question_count=len(parsed),
                needs_review_count=file_review_cnt,
            )
        )
        all_questions.extend(parsed)

    if not all_questions:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "Không tìm thấy câu hỏi trắc nghiệm nào trong các file Word đã chọn. "
                "Vui lòng đảm bảo câu hỏi bắt đầu bằng 'Câu 1:', '1.' và đáp án theo dạng 'A.', 'B.', 'C.', 'D.'."
            ),
        )

    total_review = sum(1 for q in all_questions if q.get("needs_review"))
    return DocxPreviewResponseOut(
        total_files=len(files),
        total_questions=len(all_questions),
        needs_review_count=total_review,
        file_summaries=file_summaries,
        questions=all_questions,
    )


AUTO_DOCX_DESC_COUNT_RE = re.compile(
    r"(Nhập trực tiếp từ \d+ file Word \()\d+( câu hỏi\))"
)


def _sync_auto_docx_description(description: str, exact_count: int) -> str:
    if not description:
        return description
    return AUTO_DOCX_DESC_COUNT_RE.sub(rf"\g<1>{exact_count}\g<2>", description)


@app.post(
    "/api/quizzes/import-docx",
    response_model=DocxImportSaveResponseOut,
    status_code=status.HTTP_201_CREATED,
)
def save_docx_imported_quiz(
    payload: DocxImportSaveRequest,
    db: Session = Depends(get_db),
):
    created_new = False
    if payload.quiz_id is not None:
        quiz = db.query(Quiz).filter(Quiz.id == payload.quiz_id).first()
        if not quiz:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Không tìm thấy bộ đề cần thêm câu hỏi.",
            )
    else:
        synced_desc = _sync_auto_docx_description(
            payload.description,
            len(payload.questions),
        )
        quiz = Quiz(
            title=payload.title or "Bộ đề nhập từ Word",
            description=synced_desc,
            settings_json=payload.settings_json.model_dump(),
        )
        db.add(quiz)
        db.flush()
        created_new = True

    created_questions: list[Question] = []
    for item in payload.questions:
        q = Question(
            quiz_id=quiz.id,
            type=item.type,
            content=item.content,
            time_limit=item.time_limit,
            explanation=item.explanation,
            data_json=item.data_json,
        )
        db.add(q)
        created_questions.append(q)

    db.flush()
    if not created_new and quiz.description:
        total_in_quiz = db.query(func.count(Question.id)).filter(Question.quiz_id == quiz.id).scalar() or 0
        quiz.description = _sync_auto_docx_description(quiz.description, int(total_in_quiz))

    db.commit()
    db.refresh(quiz)
    for q in created_questions:
        db.refresh(q)

    return DocxImportSaveResponseOut(
        quiz_id=quiz.id,
        title=quiz.title,
        created_new_quiz=created_new,
        imported_count=len(created_questions),
        questions=created_questions,
    )


# ---------------------------------------------------------------------------
# AI Question Generator (Gemini API + PDF / DOCX / PPTX / Text)
# ---------------------------------------------------------------------------
@app.post("/api/ai/generate", response_model=AIGenerateResponseOut)
async def ai_generate_questions(
    text: str = Form(default=""),
    num_questions: int = Form(default=5),
    question_types: str = Form(default="mcq,checkbox"),
    api_key: str = Form(default=""),
    file: UploadFile | None = File(default=None),
):
    if num_questions < 1 or num_questions > 30:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Số lượng câu hỏi cần nằm trong khoảng 1 đến 30.",
        )

    # Parse question_types (supports JSON array string or comma-separated string)
    parsed_types: list[str] = []
    raw_types = (question_types or "").strip()
    if raw_types.startswith("["):
        try:
            loaded = json.loads(raw_types)
            if isinstance(loaded, list):
                parsed_types = [str(t).strip().lower() for t in loaded if str(t).strip()]
        except json.JSONDecodeError:
            parsed_types = []
    if not parsed_types and raw_types:
        parsed_types = [t.strip().lower() for t in raw_types.split(",") if t.strip()]

    extracted_parts: list[str] = []
    if text and text.strip():
        extracted_parts.append(text.strip())

    if file is not None and file.filename:
        raw_bytes = await file.read()
        if raw_bytes:
            try:
                file_text = extract_text_from_file(file.filename, raw_bytes)
            except ValueError as exc:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=str(exc),
                ) from exc
            except Exception as exc:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Không thể đọc nội dung từ file '{file.filename}': {exc}",
                ) from exc

            if not file_text:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=(
                        f"Không trích xuất được văn bản từ file '{file.filename}' "
                        "(có thể file PDF dạng ảnh scan chưa OCR hoặc file trống)."
                    ),
                )
            extracted_parts.append(file_text)

    combined_text = "\n\n".join(extracted_parts).strip()
    if not combined_text:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Vui lòng nhập văn bản hoặc tải lên tài liệu (.pdf, .docx, .pptx, .txt).",
        )

    try:
        result = generate_questions_with_gemini(
            source_text=combined_text,
            num_questions=num_questions,
            question_types=parsed_types,
            api_key=api_key,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Lỗi khi gọi Gemini AI: {exc}",
        ) from exc

    return AIGenerateResponseOut(**result)


# ---------------------------------------------------------------------------
# Reports & Analytics
# ---------------------------------------------------------------------------
@app.get("/api/reports/overview", response_model=ReportResponseOut)
def get_reports_overview(db: Session = Depends(get_db)):
    return build_report(db, quiz_id=None)


@app.get("/api/quizzes/{quiz_id}/reports", response_model=ReportResponseOut)
def get_quiz_reports(quiz_id: int, db: Session = Depends(get_db)):
    quiz = db.query(Quiz).filter(Quiz.id == quiz_id).first()
    if not quiz:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy bộ đề.",
        )
    return build_report(db, quiz_id=quiz_id)
