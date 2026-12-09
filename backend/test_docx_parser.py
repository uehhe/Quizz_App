"""Automated test script verifying docx_parser across ALL real-world Word formats:
- Original 11 MCQ/Checkbox cases (bold, underline, red, highlight, single-line 4 options,
  anti-false-positive, asterisk, Đáp án:, Giải thích:, 2x2 table, needs_review)
- NEW Dạng A (Câu 10): true_false_group (1., 2., 3., 4. with red Đúng/Sai lines underneath)
- NEW Dạng B (Câu 17): drag_drop with ___(1)___, ___(2)___, distractors line, 2-row answer table
- NEW Dạng C (Câu 18): match with 2-row answer table + distractors line
- Plus variation: _(1)_ short placeholder & auto-numbered true_false_group
"""

import io
from docx import Document
from docx.enum.text import WD_COLOR_INDEX
from docx.shared import RGBColor

from docx_parser import parse_docx_bytes


def _add_red_paragraph(doc: Document, text: str):
    p = doc.add_paragraph()
    r = p.add_run(text)
    r.font.color.rgb = RGBColor(0xDC, 0x26, 0x26)
    return p


def _set_red_cell(cell, text: str):
    cell.text = ""
    p = cell.paragraphs[0]
    r = p.add_run(text)
    r.font.color.rgb = RGBColor(0xDC, 0x26, 0x26)


def build_sample_test_docx() -> bytes:
    doc = Document()

    # Realistic document header noise (MUST NOT become phantom questions!)
    doc.add_paragraph("ĐỀ CƯƠNG ÔN TẬP HỌC KỲ II")
    doc.add_paragraph("BÀI 1: PHÂN TÍCH VÀ QUẢN LÍ YÊU CẦU")
    doc.add_paragraph("Môn học: Kỹ nghệ yêu cầu phần mềm")
    doc.add_paragraph("Thời gian làm bài: 60 phút")
    _add_red_paragraph(doc, "Lưu ý: Đáp án đúng được tô đỏ hoặc in đậm.")
    doc.add_paragraph("   ")
    doc.add_paragraph("==========")
    doc.add_paragraph("PHẦN I: TRẮC NGHIỆM KHÁCH QUAN")

    # Case 1: Bold correct answer (B)
    doc.add_paragraph("Câu 1: Mã trạng thái HTTP 201 có ý nghĩa là gì?")
    doc.add_paragraph("A. OK")
    p = doc.add_paragraph()
    r = p.add_run("B. Created")
    r.bold = True
    doc.add_paragraph("C. No Content")
    doc.add_paragraph("D. Not Found")

    # Case 2: Underlined correct answer (C)
    doc.add_paragraph("Câu 2. Đâu là kiểu dữ liệu bất biến trong Python?")
    doc.add_paragraph("A. list")
    doc.add_paragraph("B. dict")
    doc.add_paragraph("Trang 1 / 4")
    p = doc.add_paragraph()
    r = p.add_run("C. tuple")
    r.underline = True
    doc.add_paragraph("D. set")

    # Case 3: Red-colored text correct answer (A)
    doc.add_paragraph("Bài 3. Giao thức bảo mật sử dụng TLS/SSL trên Web là gì?")
    p = doc.add_paragraph()
    r = p.add_run("A. HTTPS")
    r.font.color.rgb = RGBColor(0xFF, 0x00, 0x00)
    p2 = doc.add_paragraph()
    r2 = p2.add_run("B. FTP")
    r2.font.color.rgb = RGBColor(0x00, 0x00, 0x00)
    doc.add_paragraph("C. SMTP")
    doc.add_paragraph("D. Telnet")

    # Case 4: Yellow highlight correct answer (D)
    doc.add_paragraph("Question 4: Framework frontend nào dùng JSX?")
    doc.add_paragraph("A) Angular")
    doc.add_paragraph("B) Vue")
    doc.add_paragraph("C) Svelte")
    p = doc.add_paragraph()
    r = p.add_run("D) React")
    r.font.highlight_color = WD_COLOR_INDEX.YELLOW

    # Case 5: All 4 options on ONE line separated by Tabs, option C colored red
    doc.add_paragraph("5. Độ phức tạp thuật toán Fisher-Yates là bao nhiêu?")
    p = doc.add_paragraph()
    p.add_run("A. O(1)\tB. O(log n)\t")
    r_correct = p.add_run("C. O(n)")
    r_correct.font.color.rgb = RGBColor(0xDC, 0x26, 0x26)
    p.add_run("\tD. O(n^2)")

    # Case 6: All 4 options on ONE line separated by multiple spaces, 2 answers -> checkbox
    doc.add_paragraph("Câu 6: Chọn các hệ quản trị CSDL quan hệ (RDBMS):")
    p = doc.add_paragraph()
    r_a = p.add_run("A. PostgreSQL")
    r_a.bold = True
    p.add_run("    B. MongoDB    ")
    r_c = p.add_run("C. SQLite")
    r_c.font.highlight_color = WD_COLOR_INDEX.YELLOW
    p.add_run("    D. Redis")

    # Case 7: Anti-false-positive: ALL 4 options bold, only C underlined
    doc.add_paragraph("Câu 7: Khi tất cả đáp án đều bị in đậm, đáp án gạch chân phải được chọn:")
    for idx, text in enumerate(["A. Sai 1", "B. Sai 2", "C. Đúng vì gạch chân", "D. Sai 4"]):
        p = doc.add_paragraph()
        r = p.add_run(text)
        r.bold = True
        if idx == 2:
            r.underline = True

    # Case 8: Anti-false-positive: ALL 4 options bold, fallback to 'Đáp án: D'
    doc.add_paragraph("Câu 8: Tất cả in đậm và có dòng Đáp án dự phòng:")
    for text in ["A. Phương án 1", "B. Phương án 2", "C. Phương án 3", "D. Phương án 4"]:
        p = doc.add_paragraph()
        r = p.add_run(text)
        r.bold = True
    doc.add_paragraph("Đáp án: D")

    # Case 9: Multi-line question + asterisk (*B.) + Giải thích
    doc.add_paragraph("Câu 9: Cho đoạn mã sau:")
    doc.add_paragraph("x = 1.5 + 2.5")
    doc.add_paragraph("Giá trị của x là bao nhiêu?")
    doc.add_paragraph("A. 3.0")
    doc.add_paragraph("*B. 4.0")
    doc.add_paragraph("C. 5.0")
    doc.add_paragraph("D. Lỗi cú pháp")
    doc.add_paragraph("Giải thích: 1.5 + 2.5 cho kết quả số thực 4.0 trong Python.")
    doc.add_paragraph("PHẦN II: ĐÚNG / SAI NHIỀU PHÁT BIỂU")
    doc.add_paragraph("- 2 -")

    # Case 10 (Dạng A - Câu 10 mẫu): true_false_group with 4 numbered statements + red Đúng/Sai
    doc.add_paragraph("Câu 10: Xác định tính Đúng/Sai của các phát biểu sau về RUP:")
    doc.add_paragraph("1. Trong RUP, RE tập trung chủ yếu ở pha Construction.")
    _add_red_paragraph(doc, "Sai")
    doc.add_paragraph("2. Pha Inception giúp xác định tầm nhìn và phạm vi ban đầu của dự án.")
    _add_red_paragraph(doc, "Đúng")
    doc.add_paragraph("3. Pha Elaboration xây dựng kiến trúc nền tảng cho hệ thống.")
    _add_red_paragraph(doc, "Đúng")
    doc.add_paragraph("4. Kiểm thử hệ thống chỉ bắt đầu sau khi kết thúc pha Transition.")
    _add_red_paragraph(doc, "Sai")
    doc.add_paragraph("Giải thích: Trong RUP, RE diễn ra mạnh nhất ở pha Inception và Elaboration.")

    # Case 11: Word Table 2x2 MCQ options + multi-answer key (preserved backward compat)
    doc.add_paragraph("Câu 11: Chọn các ngôn ngữ biên dịch tĩnh (nằm trong bảng Word):")
    tbl_mcq = doc.add_table(rows=2, cols=2)
    tbl_mcq.cell(0, 0).text = "A. Go"
    tbl_mcq.cell(0, 1).text = "B. Python"
    tbl_mcq.cell(1, 0).text = "C. Rust"
    tbl_mcq.cell(1, 1).text = "D. JavaScript"
    doc.add_paragraph("Đáp án: A, C")

    # Case 12: Missing correct answer -> needs_review = True
    doc.add_paragraph("Câu 12: Câu hỏi chưa đánh dấu đáp án đúng?")
    doc.add_paragraph("A. Lựa chọn 1")
    doc.add_paragraph("B. Lựa chọn 2")
    doc.add_paragraph("C. Lựa chọn 3")
    doc.add_paragraph("D. Lựa chọn 4")

    # Case 13 (Dạng B - Câu 17 mẫu): drag_drop with ___(1)___, ___(2)___, distractors, 2-row table
    doc.add_paragraph("Câu 17: Kéo/thả các thuật ngữ thích hợp vào chỗ trống:")
    doc.add_paragraph(
        "Trong quy trình RUP, pha ___(1)___ tập trung xác định phạm vi ban đầu, "
        "pha ___(2)___ xây dựng kiến trúc nền tảng, và pha _(3)_ bàn giao sản phẩm cho người dùng."
    )
    doc.add_paragraph("Inception\tElaboration\tTransition\tConstruction\tMaintenance")
    tbl_dd = doc.add_table(rows=2, cols=3)
    tbl_dd.cell(0, 0).text = "(1)"
    tbl_dd.cell(0, 1).text = "(2)"
    tbl_dd.cell(0, 2).text = "(3)"
    _set_red_cell(tbl_dd.cell(1, 0), "Inception")
    _set_red_cell(tbl_dd.cell(1, 1), "Elaboration")
    _set_red_cell(tbl_dd.cell(1, 2), "Transition")

    # Case 14 (Dạng C - Câu 18 mẫu): match with 2-row table + distractors line
    doc.add_paragraph("Câu 18: Hãy kéo / thả để ghép mỗi hoạt động RE với mô tả tương ứng:")
    doc.add_paragraph("Elicitation    Specification    Validation    Coding    Deployment")
    tbl_match = doc.add_table(rows=2, cols=3)
    tbl_match.cell(0, 0).text = "Thu thập yêu cầu từ các bên liên quan"
    tbl_match.cell(0, 1).text = "Tài liệu hóa đặc tả yêu cầu (SRS)"
    tbl_match.cell(0, 2).text = "Thẩm định yêu cầu đúng với nhu cầu thực tế"
    _set_red_cell(tbl_match.cell(1, 0), "Elicitation")
    _set_red_cell(tbl_match.cell(1, 1), "Specification")
    _set_red_cell(tbl_match.cell(1, 2), "Validation")

    # Case 15 (Dạng D - fill_blank Cách 1: Đáp án: với dấu / và khoảng trắng thừa)
    doc.add_paragraph("Câu 19: Tài liệu đặc tả yêu cầu phần mềm trong tiếng Anh viết tắt là gì?")
    doc.add_paragraph("Đáp án:  SRS / Software Requirements Specification  ")
    doc.add_paragraph("Giải thích: SRS là viết tắt của Software Requirements Specification.")

    # Case 16 (Dạng D - fill_blank Cách 2: Đoạn văn đáp án tô màu đỏ ngay dưới đề bài)
    doc.add_paragraph("Câu 20: Quy trình phát triển phần mềm hướng lặp và tăng trưởng của IBM có tên viết tắt là gì?")
    _add_red_paragraph(doc, "  RUP ; Rational Unified Process  ")

    # Case 17 (Dạng A biến thể chữ cái a., b., c., d. kèm Đúng/Sai màu đỏ)
    doc.add_paragraph("Câu 21: Các phát biểu sau đây đúng hay sai?")
    doc.add_paragraph("a. Yêu cầu phi chức năng mô tả các thuộc tính chất lượng như hiệu năng và bảo mật.")
    _add_red_paragraph(doc, "Đúng")
    doc.add_paragraph("b. Prototyping không giúp ích trong việc làm rõ yêu cầu từ khách hàng.")
    _add_red_paragraph(doc, "Sai")
    doc.add_paragraph("c. Tài liệu SRS cần nhất quán và không mơ hồ.")
    _add_red_paragraph(doc, "Đúng")
    doc.add_paragraph("d. Kiểm chứng (Verification) trả lời câu hỏi 'Ta có đang xây dựng đúng sản phẩm khách hàng cần không?'.")
    _add_red_paragraph(doc, "Sai")

    # Case 18 (Dạng B2 - Kéo thả vào cột: 2 cột x 2 dòng mỗi ô, kiểm tra cả paragraphs lẫn Shift+Enter + distractor)
    doc.add_paragraph("Câu 22: Kéo thả các phát biểu sau vào đúng cột tương ứng:")
    doc.add_paragraph(
        "Hệ thống cho phép đăng nhập    Cho phép xuất báo cáo PDF    "
        "Thời gian phản hồi < 2 giây    Hỗ trợ 5000 người dùng đồng thời    Thiết kế logo"
    )
    tbl_col_dd = doc.add_table(rows=2, cols=2)
    tbl_col_dd.cell(0, 0).text = "Yêu cầu chức năng (FR)"
    tbl_col_dd.cell(0, 1).text = "Yêu cầu phi chức năng (NFR)"
    # Col 0: 2 separate paragraphs + empty line + bullet prefix
    c0 = tbl_col_dd.cell(1, 0)
    c0.text = ""
    c0.paragraphs[0].add_run("- Hệ thống cho phép đăng nhập")
    c0.add_paragraph("   ")
    c0.add_paragraph("• Cho phép xuất báo cáo PDF")
    # Col 1: Shift+Enter soft break inside single paragraph
    c1 = tbl_col_dd.cell(1, 1)
    c1.text = ""
    r1 = c1.paragraphs[0].add_run("Thời gian phản hồi < 2 giây")
    r1.add_break()
    r1.add_text("Hỗ trợ 5000 người dùng đồng thời")

    # Case 19 (Dạng B2 - Bảng phân loại 3 hàng x 2 cột)
    doc.add_paragraph("Câu 23: Phân loại các công nghệ sau vào đúng nhóm:")
    tbl_multi_row = doc.add_table(rows=3, cols=2)
    tbl_multi_row.cell(0, 0).text = "Frontend"
    tbl_multi_row.cell(0, 1).text = "Backend"
    tbl_multi_row.cell(1, 0).text = "React"
    tbl_multi_row.cell(1, 1).text = "FastAPI"
    tbl_multi_row.cell(2, 0).text = "Vue"
    tbl_multi_row.cell(2, 1).text = "PostgreSQL"

    # Case 20 (Dạng B2 - 2 hàng x 2 cột nhưng có từ khóa 'vào cột')
    doc.add_paragraph("Câu 24: Kéo thả các thẻ sau vào cột phù hợp:")
    tbl_col_single = doc.add_table(rows=2, cols=2)
    tbl_col_single.cell(0, 0).text = "Nhóm A"
    tbl_col_single.cell(0, 1).text = "Nhóm B"
    tbl_col_single.cell(1, 0).text = "Thẻ A1"
    tbl_col_single.cell(1, 1).text = "Thẻ B1"

    # Case 21 (Dạng B1b - Câu 35 mẫu: Bảng 1x2, 1 chỗ trống _________, ô phải có dấu phẩy giữ nguyên + distractors)
    doc.add_paragraph("Câu 35: Kéo/thả đáp án thích hợp vào chỗ trống:")
    doc.add_paragraph(
        "Hòa bình, hữu nghị    Độc lập, tự do    Ấm no, hạnh phúc    Thống nhất, toàn vẹn"
    )
    tbl_1x2_one = doc.add_table(rows=1, cols=2)
    tbl_1x2_one.cell(0, 0).text = '"Không có gì quý hơn _________."'
    _set_red_cell(tbl_1x2_one.cell(0, 1), "Độc lập, tự do")

    # Case 22 (Dạng B1b - Câu 36 mẫu: Bảng 1x2, 2 chỗ trống _________, ô phải phân tách bằng dấu phẩy + distractors Tab)
    doc.add_paragraph("Câu 36: Kéo/thả các từ thích hợp vào chỗ trống:")
    doc.add_paragraph("Cút\tNhào\tĐánh\tThắng\tChạy")
    tbl_1x2_two = doc.add_table(rows=1, cols=2)
    tbl_1x2_two.cell(0, 0).text = '"Đánh cho Mỹ _________, đánh cho ngụy _________."'
    _set_red_cell(tbl_1x2_two.cell(0, 1), "Cút, nhào")

    # Case 23 (Dạng B1b - Biến thể bảng 1x2 với 2 chỗ trống, ô phải xuống dòng riêng cho từng đáp án)
    doc.add_paragraph("Câu 37: Điền các cụm từ thích hợp vào chỗ trống:")
    tbl_1x2_lines = doc.add_table(rows=1, cols=2)
    tbl_1x2_lines.cell(0, 0).text = "Mục tiêu thứ nhất là _________ và mục tiêu thứ hai là _________."
    c_right = tbl_1x2_lines.cell(0, 1)
    c_right.text = ""
    r_a = c_right.paragraphs[0].add_run("Độc lập, tự do")
    r_a.font.color.rgb = RGBColor(0xDC, 0x26, 0x26)
    p_b = c_right.add_paragraph()
    r_b = p_b.add_run("Hòa bình, hữu nghị")
    r_b.font.color.rgb = RGBColor(0xDC, 0x26, 0x26)

    # Realistic footer & end-of-file noise (MUST NOT become phantom questions or corrupt last question!)
    doc.add_paragraph("----------")
    doc.add_paragraph("--- HẾT ---")
    doc.add_paragraph("Trang 4 / 4")
    doc.add_paragraph("1. Ghi chú: Sinh viên không sử dụng tài liệu trong phòng thi.")
    _add_red_paragraph(doc, "Chúc các bạn thi tốt!")
    doc.add_paragraph("   ")

    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def run_tests():
    raw_docx = build_sample_test_docx()
    questions = parse_docx_bytes("de_cuong_mau.docx", raw_docx)

    assert len(questions) == 23, f"Expected 23 questions, got {len(questions)}"

    # Verify MCQ/Checkbox cases (indices 0..8, 10, 11)
    mcq_checks = [
        (0, "mcq", [1], False, "Bold option B"),
        (1, "mcq", [2], False, "Underlined option C"),
        (2, "mcq", [0], False, "Red-colored option A"),
        (3, "mcq", [3], False, "Yellow-highlighted option D"),
        (4, "mcq", [2], False, "4 options on 1 line (Tab) with red C"),
        (5, "checkbox", [0, 2], False, "4 options on 1 line (spaces) bold A + yellow C"),
        (6, "mcq", [2], False, "Anti-false-positive all bold + underlined C"),
        (7, "mcq", [3], False, "Anti-false-positive all bold + fallback Đáp án: D"),
        (8, "mcq", [1], False, "Multi-line stem + *B. + Giải thích"),
        (10, "checkbox", [0, 2], False, "Word Table 2x2 MCQ options + Đáp án: A, C"),
        (11, "mcq", [], True, "No answer -> needs_review=True"),
    ]
    for idx, exp_type, exp_correct, exp_review, desc in mcq_checks:
        q = questions[idx]
        assert q["type"] == exp_type, f"Q[{idx}] ({desc}): got type {q['type']}"
        assert q["data_json"]["correct"] == exp_correct, (
            f"Q[{idx}] ({desc}): expected {exp_correct}, got {q['data_json']['correct']}"
        )
        assert q["needs_review"] is exp_review
        assert q["time_limit"] == 0
        print(f"  [PASS] MCQ/CB #{idx + 1}: {desc}")

    # Verify Dạng A — Câu 10 (index 9): true_false_group
    q10 = questions[9]
    assert q10["type"] == "true_false_group", f"Expected true_false_group, got {q10['type']}"
    assert q10["needs_review"] is False
    stmts = q10["data_json"]["statements"]
    assert len(stmts) == 4, f"Expected 4 statements, got {len(stmts)}"
    assert stmts[0] == {
        "text": "Trong RUP, RE tập trung chủ yếu ở pha Construction.",
        "answer": False,
    }
    assert [s["answer"] for s in stmts] == [False, True, True, False]
    assert "Inception" in q10["explanation"]
    print(f"  [PASS] Dạng A (Câu 10): true_false_group -> 4 statements, answers={[s['answer'] for s in stmts]}")

    # Verify Dạng B — Câu 17 (index 12): drag_drop with 2-row table + distractors
    q17 = questions[12]
    assert q17["type"] == "drag_drop", f"Expected drag_drop, got {q17['type']}"
    assert q17["needs_review"] is False
    dd = q17["data_json"]
    assert "{{0}}" in dd["template"] and "{{1}}" in dd["template"] and "{{2}}" in dd["template"]
    assert "___(1)___" not in dd["template"] and "_(3)_" not in dd["template"]
    assert dd["blanks"] == ["Inception", "Elaboration", "Transition"], f"Got blanks: {dd['blanks']}"
    assert dd["distractors"] == ["Construction", "Maintenance"], f"Got distractors: {dd['distractors']}"
    print(f"  [PASS] Dạng B (Câu 17): drag_drop -> blanks={dd['blanks']}, distractors={dd['distractors']}")

    # Verify Dạng C — Câu 18 (index 13): match with 2-row table + distractors
    q18 = questions[13]
    assert q18["type"] == "match", f"Expected match, got {q18['type']}"
    assert q18["needs_review"] is False
    md = q18["data_json"]
    assert len(md["pairs"]) == 3
    assert md["pairs"][0] == {
        "left": "Thu thập yêu cầu từ các bên liên quan",
        "right": "Elicitation",
    }
    assert md["pairs"][1]["right"] == "Specification"
    assert md["pairs"][2]["right"] == "Validation"
    assert md["distractors"] == ["Coding", "Deployment"], f"Got match distractors: {md.get('distractors')}"
    print(f"  [PASS] Dạng C (Câu 18): match -> {len(md['pairs'])} pairs, distractors={md['distractors']}")

    # Verify Dạng D — Câu 19 (index 14): fill_blank Cách 1 (Đáp án: với '/')
    q19 = questions[14]
    assert q19["type"] == "fill_blank", f"Expected fill_blank, got {q19['type']}"
    assert q19["needs_review"] is False
    assert q19["data_json"] == {
        "accepted_answers": ["SRS", "Software Requirements Specification"],
        "case_sensitive": False,
    }, f"Got q19 data_json: {q19['data_json']}"
    assert "Software Requirements Specification" in q19["explanation"]
    print(f"  [PASS] Dạng D (Câu 19 - Đáp án:): fill_blank -> {q19['data_json']}")

    # Verify Dạng D — Câu 20 (index 15): fill_blank Cách 2 (Đáp án tô màu đỏ với ';')
    q20 = questions[15]
    assert q20["type"] == "fill_blank", f"Expected fill_blank, got {q20['type']}"
    assert q20["needs_review"] is False
    assert q20["data_json"] == {
        "accepted_answers": ["RUP", "Rational Unified Process"],
        "case_sensitive": False,
    }, f"Got q20 data_json: {q20['data_json']}"
    print(f"  [PASS] Dạng D (Câu 20 - Tô đỏ): fill_blank -> {q20['data_json']}")

    # Verify Dạng A biến thể (Câu 21, index 16): a., b., c., d. + Đúng/Sai màu đỏ
    q21 = questions[16]
    assert q21["type"] == "true_false_group", f"Expected true_false_group, got {q21['type']}"
    assert q21["needs_review"] is False
    assert "Các phát biểu sau đây đúng hay sai?" in q21["content"]
    stmts21 = q21["data_json"]["statements"]
    assert len(stmts21) == 4, f"Expected 4 statements, got {len(stmts21)}"
    assert [s["answer"] for s in stmts21] == [True, False, True, False]
    assert stmts21[0]["text"].startswith("Yêu cầu phi chức năng")
    # Ensure noise lines did NOT contaminate neighboring options/explanations
    assert "Trang 1" not in questions[1]["data_json"]["options"][1]
    assert "PHẦN II" not in questions[8]["explanation"]
    assert "HẾT" not in stmts21[-1]["text"]
    print(f"  [PASS] Dạng A biến thể (Câu 21 - a,b,c,d): true_false_group -> 4 statements, answers={[s['answer'] for s in stmts21]}")

    # Verify Dạng B2 (Câu 22, index 17): 2-col multi-paragraph + Shift+Enter -> 4 independent cards
    from schemas import QuestionCreate

    q22 = questions[17]
    assert q22["type"] == "drag_drop", f"Expected drag_drop, got {q22['type']}"
    assert q22["needs_review"] is False
    d22 = q22["data_json"]
    assert d22["blanks"] == [
        "Hệ thống cho phép đăng nhập",
        "Cho phép xuất báo cáo PDF",
        "Thời gian phản hồi < 2 giây",
        "Hỗ trợ 5000 người dùng đồng thời",
    ], f"Got q22 blanks: {d22['blanks']}"
    assert d22["groups"] == [[0, 1], [2, 3]], f"Got q22 groups: {d22.get('groups')}"
    assert d22["distractors"] == ["Thiết kế logo"], f"Got q22 distractors: {d22.get('distractors')}"
    assert "Yêu cầu chức năng (FR):" in d22["template"]
    assert "Yêu cầu phi chức năng (NFR):" in d22["template"]
    validated22 = QuestionCreate(
        type=q22["type"],
        content=q22["content"],
        time_limit=q22["time_limit"],
        explanation=q22["explanation"],
        data_json=q22["data_json"],
    )
    assert validated22.data_json["groups"] == [[0, 1], [2, 3]]
    print(f"  [PASS] Dạng B2 (Câu 22 - 2 cột x 2 dòng): drag_drop -> 4 thẻ riêng biệt, groups={d22['groups']}, distractors={d22['distractors']}")

    # Verify Dạng B2 (Câu 23, index 18): 3-row x 2-col classification table
    q23 = questions[18]
    assert q23["type"] == "drag_drop", f"Expected drag_drop, got {q23['type']}"
    d23 = q23["data_json"]
    assert d23["blanks"] == ["React", "Vue", "FastAPI", "PostgreSQL"], f"Got q23 blanks: {d23['blanks']}"
    assert d23["groups"] == [[0, 1], [2, 3]]
    print(f"  [PASS] Dạng B2 (Câu 23 - 3 hàng x 2 cột): drag_drop -> blanks={d23['blanks']}, groups={d23['groups']}")

    # Verify Dạng B2 (Câu 24, index 19): 'vào cột' keyword with 1 line/cell
    q24 = questions[19]
    assert q24["type"] == "drag_drop", f"Expected drag_drop, got {q24['type']}"
    d24 = q24["data_json"]
    assert d24["blanks"] == ["Thẻ A1", "Thẻ B1"]
    assert d24["groups"] == [[0], [1]]
    print(f"  [PASS] Dạng B2 (Câu 24 - từ khóa 'vào cột'): drag_drop -> blanks={d24['blanks']}, groups={d24['groups']}")

    # Verify Dạng B1b (Câu 35, index 20): 1x2 table, 1 blank -> keep comma intact + distractors
    q35 = questions[20]
    assert q35["type"] == "drag_drop", f"Expected drag_drop, got {q35['type']}"
    assert q35["needs_review"] is False
    d35 = q35["data_json"]
    assert d35["template"] == '"Không có gì quý hơn {{0}}."', f"Got q35 template: {d35['template']}"
    assert d35["blanks"] == ["Độc lập, tự do"], f"Got q35 blanks: {d35['blanks']}"
    assert d35["distractors"] == [
        "Hòa bình, hữu nghị",
        "Ấm no, hạnh phúc",
        "Thống nhất, toàn vẹn",
    ], f"Got q35 distractors: {d35['distractors']}"
    QuestionCreate(
        type=q35["type"],
        content=q35["content"],
        time_limit=q35["time_limit"],
        explanation=q35["explanation"],
        data_json=q35["data_json"],
    )
    print(f"  [PASS] Dạng B1b (Câu 35 - 1x2 1 chỗ trống): drag_drop -> blanks={d35['blanks']}, distractors={d35['distractors']}")

    # Verify Dạng B1b (Câu 36, index 21): 1x2 table, 2 blanks -> split comma + Tab distractors
    q36 = questions[21]
    assert q36["type"] == "drag_drop", f"Expected drag_drop, got {q36['type']}"
    assert q36["needs_review"] is False
    d36 = q36["data_json"]
    assert d36["template"] == '"Đánh cho Mỹ {{0}}, đánh cho ngụy {{1}}."', f"Got q36 template: {d36['template']}"
    assert d36["blanks"] == ["Cút", "nhào"], f"Got q36 blanks: {d36['blanks']}"
    assert d36["distractors"] == ["Đánh", "Thắng", "Chạy"], f"Got q36 distractors: {d36['distractors']}"
    QuestionCreate(
        type=q36["type"],
        content=q36["content"],
        time_limit=q36["time_limit"],
        explanation=q36["explanation"],
        data_json=q36["data_json"],
    )
    print(f"  [PASS] Dạng B1b (Câu 36 - 1x2 2 chỗ trống dấu phẩy): drag_drop -> blanks={d36['blanks']}, distractors={d36['distractors']}")

    # Verify Dạng B1b (Câu 37, index 22): 1x2 table, 2 blanks -> 2 paragraphs in right cell
    q37 = questions[22]
    assert q37["type"] == "drag_drop", f"Expected drag_drop, got {q37['type']}"
    assert q37["needs_review"] is False
    d37 = q37["data_json"]
    assert d37["blanks"] == ["Độc lập, tự do", "Hòa bình, hữu nghị"], f"Got q37 blanks: {d37['blanks']}"
    assert d37["distractors"] == []
    QuestionCreate(
        type=q37["type"],
        content=q37["content"],
        time_limit=q37["time_limit"],
        explanation=q37["explanation"],
        data_json=q37["data_json"],
    )
    print(f"  [PASS] Dạng B1b (Câu 37 - 1x2 2 chỗ trống xuống dòng): drag_drop -> blanks={d37['blanks']}")

    print("  [PASS] Noise filter: headers, 'BÀI 1:' title, red 'Lưu ý:', 'Trang 1/4', 'PHẦN II', '--- HẾT ---', footer notes all cleanly ignored!")

    print("\nALL 23 DOCX PARSER TEST CASES (INCLUDING 1x2 TABLES, MULTI-LINE COLUMN DRAG-DROP & NOISE FILTERING) PASSED 100%!")


if __name__ == "__main__":
    run_tests()
