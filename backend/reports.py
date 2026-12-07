from sqlalchemy import case, func
from sqlalchemy.orm import Session

from models import Attempt, AttemptAnswer, Question, Quiz
from schemas import (
    HardestQuestionOut,
    ReportQuizOptionOut,
    ReportResponseOut,
    ReportScorePointOut,
)


def build_report(db: Session, quiz_id: int | None = None) -> ReportResponseOut:
    quiz_title_map = {q.id: q.title for q in db.query(Quiz.id, Quiz.title).all()}

    # Summary options for quiz filter dropdown
    quiz_agg_rows = (
        db.query(
            Quiz.id,
            Quiz.title,
            func.count(Attempt.id).label("attempt_count"),
            func.coalesce(func.avg(Attempt.accuracy_rate), 0.0).label("avg_accuracy_rate"),
        )
        .outerjoin(Attempt, Attempt.quiz_id == Quiz.id)
        .group_by(Quiz.id, Quiz.title)
        .order_by(Quiz.created_at.desc(), Quiz.id.desc())
        .all()
    )
    quiz_options = [
        ReportQuizOptionOut(
            id=row.id,
            title=row.title,
            attempt_count=int(row.attempt_count or 0),
            avg_accuracy_rate=round(float(row.avg_accuracy_rate or 0.0), 1),
        )
        for row in quiz_agg_rows
    ]

    attempts_query = db.query(Attempt)
    if quiz_id is not None:
        attempts_query = attempts_query.filter(Attempt.quiz_id == quiz_id)
    attempts = attempts_query.order_by(Attempt.finished_at.asc(), Attempt.id.asc()).all()

    total_attempts = len(attempts)
    attempt_ids = [a.id for a in attempts]

    if not attempt_ids:
        return ReportResponseOut(
            scope="quiz" if quiz_id is not None else "overview",
            quiz_id=quiz_id,
            quiz_title=quiz_title_map.get(quiz_id) if quiz_id is not None else None,
            total_attempts=0,
            total_answers=0,
            total_correct_answers=0,
            total_wrong_answers=0,
            overall_accuracy_rate=0.0,
            average_score_rate=0.0,
            avg_time_per_question_seconds=0.0,
            score_trend=[],
            hardest_questions=[],
            quizzes=quiz_options,
        )

    # Aggregate answer metrics across selected attempts
    answer_totals = (
        db.query(
            func.count(AttemptAnswer.id).label("total_answers"),
            func.coalesce(
                func.sum(case((AttemptAnswer.is_correct == True, 1), else_=0)),  # noqa: E712
                0,
            ).label("correct_answers"),
            func.coalesce(func.avg(AttemptAnswer.time_spent_seconds), 0.0).label("avg_time"),
        )
        .filter(AttemptAnswer.attempt_id.in_(attempt_ids))
        .first()
    )

    total_answers = int(answer_totals.total_answers or 0)
    total_correct = int(answer_totals.correct_answers or 0)
    total_wrong = max(0, total_answers - total_correct)
    overall_accuracy_rate = (
        round((total_correct / total_answers) * 100.0, 1) if total_answers > 0 else 0.0
    )
    average_score_rate = (
        round(sum(float(a.accuracy_rate) for a in attempts) / total_attempts, 1)
        if total_attempts > 0
        else 0.0
    )
    avg_time_per_question = round(float(answer_totals.avg_time or 0.0), 2)

    # Average time per attempt for score trend tooltip
    attempt_avg_times = dict(
        db.query(
            AttemptAnswer.attempt_id,
            func.coalesce(func.avg(AttemptAnswer.time_spent_seconds), 0.0),
        )
        .filter(AttemptAnswer.attempt_id.in_(attempt_ids))
        .group_by(AttemptAnswer.attempt_id)
        .all()
    )

    score_trend = [
        ReportScorePointOut(
            attempt_id=a.id,
            quiz_id=a.quiz_id,
            quiz_title=quiz_title_map.get(a.quiz_id, f"Bộ đề #{a.quiz_id}"),
            finished_at=a.finished_at,
            score=a.score,
            total_questions=a.total_questions,
            accuracy_rate=round(float(a.accuracy_rate), 1),
            avg_time_seconds=round(float(attempt_avg_times.get(a.id, 0.0)), 2),
        )
        for a in attempts
    ]

    # Top hardest questions (highest wrong rate)
    hardest_rows = (
        db.query(
            Question.id.label("question_id"),
            Question.quiz_id.label("quiz_id"),
            Question.type.label("type"),
            Question.content.label("content"),
            func.count(AttemptAnswer.id).label("total_attempts"),
            func.coalesce(
                func.sum(case((AttemptAnswer.is_correct == True, 1), else_=0)),  # noqa: E712
                0,
            ).label("correct_count"),
            func.coalesce(func.avg(AttemptAnswer.time_spent_seconds), 0.0).label("avg_time"),
        )
        .join(Question, Question.id == AttemptAnswer.question_id)
        .filter(AttemptAnswer.attempt_id.in_(attempt_ids))
        .group_by(Question.id, Question.quiz_id, Question.type, Question.content)
        .all()
    )

    hardest_list: list[HardestQuestionOut] = []
    for row in hardest_rows:
        total_q_attempts = int(row.total_attempts or 0)
        correct_cnt = int(row.correct_count or 0)
        wrong_cnt = max(0, total_q_attempts - correct_cnt)
        wrong_rate = (
            round((wrong_cnt / total_q_attempts) * 100.0, 1) if total_q_attempts > 0 else 0.0
        )
        hardest_list.append(
            HardestQuestionOut(
                question_id=row.question_id,
                quiz_id=row.quiz_id,
                quiz_title=quiz_title_map.get(row.quiz_id, f"Bộ đề #{row.quiz_id}"),
                type=row.type,
                content=row.content,
                total_attempts=total_q_attempts,
                correct_count=correct_cnt,
                wrong_count=wrong_cnt,
                wrong_rate=wrong_rate,
                avg_time_seconds=round(float(row.avg_time or 0.0), 2),
            )
        )

    hardest_list.sort(
        key=lambda item: (-item.wrong_rate, -item.wrong_count, -item.avg_time_seconds)
    )

    return ReportResponseOut(
        scope="quiz" if quiz_id is not None else "overview",
        quiz_id=quiz_id,
        quiz_title=quiz_title_map.get(quiz_id) if quiz_id is not None else None,
        total_attempts=total_attempts,
        total_answers=total_answers,
        total_correct_answers=total_correct,
        total_wrong_answers=total_wrong,
        overall_accuracy_rate=overall_accuracy_rate,
        average_score_rate=average_score_rate,
        avg_time_per_question_seconds=avg_time_per_question,
        score_trend=score_trend,
        hardest_questions=hardest_list[:10],
        quizzes=quiz_options,
    )
