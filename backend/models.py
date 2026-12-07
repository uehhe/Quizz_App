from datetime import datetime, timezone

from sqlalchemy import (
    JSON,
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import relationship

from database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def default_quiz_settings() -> dict:
    return {
        "shuffle_questions": False,
        "shuffle_options": False,
        "show_answer_mode": "instant",
    }


class Quiz(Base):
    __tablename__ = "quizzes"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    title = Column(String(255), nullable=False)
    description = Column(Text, nullable=False, default="")
    settings_json = Column(JSON, nullable=False, default=default_quiz_settings)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    questions = relationship(
        "Question",
        back_populates="quiz",
        cascade="all, delete-orphan",
        order_by="Question.id",
    )
    attempts = relationship(
        "Attempt",
        back_populates="quiz",
        cascade="all, delete-orphan",
        order_by="Attempt.finished_at.desc()",
    )


class Question(Base):
    __tablename__ = "questions"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    quiz_id = Column(
        Integer,
        ForeignKey("quizzes.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    type = Column(String(50), nullable=False, default="mcq")
    content = Column(Text, nullable=False)
    time_limit = Column(Integer, nullable=False, default=0)
    explanation = Column(Text, nullable=False, default="")
    data_json = Column(JSON, nullable=False)

    quiz = relationship("Quiz", back_populates="questions")
    attempt_answers = relationship(
        "AttemptAnswer",
        back_populates="question",
        cascade="all, delete-orphan",
    )


class Attempt(Base):
    __tablename__ = "attempts"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    quiz_id = Column(
        Integer,
        ForeignKey("quizzes.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    started_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    finished_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    score = Column(Integer, nullable=False, default=0)
    total_questions = Column(Integer, nullable=False, default=0)
    accuracy_rate = Column(Float, nullable=False, default=0.0)

    quiz = relationship("Quiz", back_populates="attempts")
    attempt_answers = relationship(
        "AttemptAnswer",
        back_populates="attempt",
        cascade="all, delete-orphan",
        order_by="AttemptAnswer.id",
    )


class AttemptAnswer(Base):
    __tablename__ = "attempt_answers"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    attempt_id = Column(
        Integer,
        ForeignKey("attempts.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    question_id = Column(
        Integer,
        ForeignKey("questions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_answer_json = Column(JSON, nullable=False)
    is_correct = Column(Boolean, nullable=False, default=False)
    time_spent_seconds = Column(Float, nullable=False, default=0.0)

    attempt = relationship("Attempt", back_populates="attempt_answers")
    question = relationship("Question", back_populates="attempt_answers")
