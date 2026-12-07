from sqlalchemy.orm import Session

from database import Base, SessionLocal, engine
from models import Question, Quiz


NEW_TYPE_SAMPLE_QUESTIONS = [
    {
        "type": "fill_blank",
        "content": "Giao thức truyền tải siêu văn bản bảo mật sử dụng mã hóa TLS/SSL trên Web có tên viết tắt là gì?",
        "time_limit": 25,
        "explanation": (
            "HTTPS (Hypertext Transfer Protocol Secure) là phiên bản bảo mật của HTTP, "
            "sử dụng TLS/SSL để mã hóa dữ liệu truyền giữa trình duyệt và máy chủ."
        ),
        "data_json": {
            "accepted_answers": ["HTTPS", "Hypertext Transfer Protocol Secure"],
            "case_sensitive": False,
        },
    },
    {
        "type": "match",
        "content": "Hãy nối mỗi phương thức HTTP ở cột trái với mục đích sử dụng tiêu chuẩn tương ứng ở cột phải:",
        "time_limit": 45,
        "explanation": (
            "Trong chuẩn RESTful API: GET dùng để đọc dữ liệu, POST để tạo tài nguyên mới, "
            "PUT để cập nhật toàn bộ tài nguyên và DELETE để xóa tài nguyên."
        ),
        "data_json": {
            "pairs": [
                {"left": "GET", "right": "Truy vấn / đọc dữ liệu"},
                {"left": "POST", "right": "Tạo mới tài nguyên"},
                {"left": "PUT", "right": "Cập nhật toàn bộ tài nguyên"},
                {"left": "DELETE", "right": "Xóa tài nguyên"},
            ]
        },
    },
    {
        "type": "reorder",
        "content": "Hãy sắp xếp các bước trong quy trình trình duyệt gửi yêu cầu HTTP và hiển thị trang Web theo đúng thứ tự:",
        "time_limit": 45,
        "explanation": (
            "Trình duyệt trước hết phân giải tên miền qua DNS, sau đó gửi HTTP Request tới máy chủ, "
            "nhận HTTP Response rồi phân tích HTML/CSS/JS để hiển thị trang Web."
        ),
        "data_json": {
            "items": [
                "Trình duyệt phân giải tên miền qua DNS",
                "Gửi yêu cầu HTTP Request đến máy chủ",
                "Máy chủ xử lý và trả về HTTP Response",
                "Trình duyệt phân tích và hiển thị trang Web",
            ]
        },
    },
    {
        "type": "drag_drop",
        "content": "Kéo thả các thuật ngữ thích hợp vào chỗ trống để hoàn thành phát biểu về cơ sở dữ liệu quan hệ:",
        "time_limit": 40,
        "explanation": (
            "Khóa chính (Primary Key) định danh duy nhất mỗi bản ghi trong bảng, trong khi "
            "Khóa ngoại (Foreign Key) tạo liên kết tham chiếu sang khóa chính của bảng khác."
        ),
        "data_json": {
            "template": "Trong SQL, {{0}} giúp định danh duy nhất từng dòng dữ liệu, còn {{1}} dùng để liên kết giữa hai bảng với nhau.",
            "blanks": ["Primary Key", "Foreign Key"],
            "distractors": ["Index", "Trigger"],
        },
    },
]


SAMPLE_QUIZ = {
    "title": "Kiến thức Lập trình Web & Python cơ bản",
    "description": (
        "Bộ đề mẫu tổng hợp đầy đủ 6 dạng câu hỏi (Trắc nghiệm 1 đáp án, Nhiều đáp án, "
        "Điền chỗ trống, Nối cặp, Sắp xếp thứ tự và Kéo thả vào chỗ trống) kèm đếm ngược và giải thích chi tiết."
    ),
    "settings_json": {
        "shuffle_questions": False,
        "shuffle_options": True,
        "show_answer_mode": "instant",
    },
    "questions": [
        {
            "type": "mcq",
            "content": "Trong HTTP, mã trạng thái (status code) nào biểu thị tài nguyên mới đã được tạo thành công?",
            "time_limit": 25,
            "explanation": (
                "HTTP 201 Created cho biết yêu cầu đã thành công và một hoặc nhiều tài nguyên mới "
                "đã được tạo (thường dùng cho phương thức POST). 200 là OK chung, 204 là không có nội dung trả về, "
                "còn 400 là yêu cầu không hợp lệ."
            ),
            "data_json": {
                "options": [
                    "200 OK",
                    "201 Created",
                    "204 No Content",
                    "400 Bad Request",
                ],
                "correct": [1],
            },
        },
        {
            "type": "checkbox",
            "content": "Những kiểu dữ liệu nào sau đây trong Python là bất biến (immutable)? (Chọn tất cả đáp án đúng)",
            "time_limit": 35,
            "explanation": (
                "Trong Python, tuple và str là kiểu dữ liệu bất biến (không thể thay đổi trực tiếp giá trị sau khi khởi tạo). "
                "Ngược lại, list và dict là các kiểu dữ liệu khả biến (mutable)."
            ),
            "data_json": {
                "options": [
                    "tuple",
                    "list",
                    "str",
                    "dict",
                ],
                "correct": [0, 2],
            },
        },
        {
            "type": "mcq",
            "content": "Trong React, hook nào được sử dụng để xử lý side-effect như gọi API, thiết lập timer hoặc lắng nghe sự kiện?",
            "time_limit": 25,
            "explanation": (
                "useEffect được thiết kế để đồng bộ component với các hệ thống bên ngoài như gọi API, "
                "đăng ký sự kiện hoặc tạo bộ đếm thời gian, kèm hàm cleanup để tránh rò rỉ bộ nhớ."
            ),
            "data_json": {
                "options": [
                    "useMemo",
                    "useEffect",
                    "useReducer",
                    "useContext",
                ],
                "correct": [1],
            },
        },
        {
            "type": "checkbox",
            "content": "Những phát biểu nào sau đây đúng về FastAPI? (Chọn tất cả đáp án đúng)",
            "time_limit": 40,
            "explanation": (
                "FastAPI sử dụng Python type hints kết hợp Pydantic để tự động xác thực dữ liệu, "
                "hỗ trợ lập trình bất đồng bộ (async/await) và tự động tạo tài liệu OpenAPI / Swagger UI. "
                "FastAPI hoàn toàn không phụ thuộc hay yêu cầu Django ORM."
            ),
            "data_json": {
                "options": [
                    "Tự động xác thực dữ liệu đầu vào bằng Pydantic và Python type hints",
                    "Tự động sinh tài liệu tương tác Swagger UI (/docs)",
                    "Hỗ trợ bất đồng bộ với async / await",
                    "Bắt buộc phải sử dụng Django ORM để kết nối cơ sở dữ liệu",
                ],
                "correct": [0, 1, 2],
            },
        },
        {
            "type": "mcq",
            "content": "Thuật toán xáo trộn mảng Fisher-Yates có độ phức tạp thời gian chuẩn là bao nhiêu?",
            "time_limit": 30,
            "explanation": (
                "Thuật toán Fisher-Yates duyệt ngược mảng một lần duy nhất và hoán đổi mỗi phần tử "
                "với một vị trí ngẫu nhiên từ đầu mảng tới vị trí hiện tại, đạt độ phức tạp thời gian O(n) "
                "và không gian phụ O(1) khi xáo trộn tại chỗ."
            ),
            "data_json": {
                "options": [
                    "O(1)",
                    "O(log n)",
                    "O(n)",
                    "O(n log n)",
                ],
                "correct": [2],
            },
        },
        *NEW_TYPE_SAMPLE_QUESTIONS,
    ],
}


def seed_database(db: Session) -> dict[str, int]:
    """Seed initial sample quiz or safely append the 4 new question types if missing.

    Returns counts of created quizzes and questions.
    """
    existing_count = db.query(Quiz).count()
    if existing_count == 0:
        quiz = Quiz(
            title=SAMPLE_QUIZ["title"],
            description=SAMPLE_QUIZ["description"],
            settings_json=SAMPLE_QUIZ["settings_json"],
        )
        db.add(quiz)
        db.flush()

        for q in SAMPLE_QUIZ["questions"]:
            db.add(
                Question(
                    quiz_id=quiz.id,
                    type=q["type"],
                    content=q["content"],
                    time_limit=q["time_limit"],
                    explanation=q["explanation"],
                    data_json=q["data_json"],
                )
            )

        db.commit()
        return {"quizzes_added": 1, "questions_added": len(SAMPLE_QUIZ["questions"])}

    # Existing DB: safely append missing new question types (fill_blank, match, reorder, drag_drop)
    existing_types = {row[0] for row in db.query(Question.type).distinct().all()}
    missing_samples = [
        q for q in NEW_TYPE_SAMPLE_QUESTIONS if q["type"] not in existing_types
    ]
    if not missing_samples:
        return {"quizzes_added": 0, "questions_added": 0}

    target_quiz = (
        db.query(Quiz).filter(Quiz.title == SAMPLE_QUIZ["title"]).first()
        or db.query(Quiz).order_by(Quiz.id.asc()).first()
    )
    if not target_quiz:
        return {"quizzes_added": 0, "questions_added": 0}

    for q in missing_samples:
        db.add(
            Question(
                quiz_id=target_quiz.id,
                type=q["type"],
                content=q["content"],
                time_limit=q["time_limit"],
                explanation=q["explanation"],
                data_json=q["data_json"],
            )
        )

    if target_quiz.title == SAMPLE_QUIZ["title"] and "5 câu hỏi" in target_quiz.description:
        target_quiz.description = SAMPLE_QUIZ["description"]

    db.commit()
    return {"quizzes_added": 0, "questions_added": len(missing_samples)}


def main():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        result = seed_database(db)
        if result["quizzes_added"] > 0:
            print(
                f"Seeded {result['quizzes_added']} sample quiz with {result['questions_added']} questions into quiz.db."
            )
        elif result["questions_added"] > 0:
            print(
                f"Appended {result['questions_added']} new sample question(s) for the 4 new types into quiz.db."
            )
        else:
            print("Database already contains all sample question types; skipping seed.")
    finally:
        db.close()


if __name__ == "__main__":
    main()
