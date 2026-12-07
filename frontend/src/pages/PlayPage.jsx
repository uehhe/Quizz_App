import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Clock,
  FileQuestion,
  Home,
  Lightbulb,
  Play,
  Repeat,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Timer,
  TimerOff,
  Trophy,
  XCircle,
  Zap,
} from 'lucide-react';
import { api } from '../api/client';
import PlayQuestionRenderer from '../components/PlayQuestionRenderer';
import PlayReviewBody from '../components/PlayReviewBody';
import QuizSettingsFields from '../components/QuizSettingsFields';
import {
  evaluateQuestionAnswer,
  formatDuration,
  getInitialAnswerState,
  getQuestionTypeMeta,
  isAnswerReadyToConfirm,
  prepareQuizSession,
} from '../utils/shuffle';

export default function PlayPage() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [quiz, setQuiz] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Phase: 'setup' | 'playing' | 'finished'
  const [phase, setPhase] = useState('setup');

  // Session settings (temporary overrides for this attempt)
  const [sessionSettings, setSessionSettings] = useState({
    shuffle_questions: false,
    shuffle_options: false,
    show_answer_mode: 'instant',
  });
  // Default ON: disable time limit across the whole quiz
  const [disableTimeLimit, setDisableTimeLimit] = useState(true);
  // Default ON: auto-advance to next question after answering
  const [autoAdvance, setAutoAdvance] = useState(true);
  // Default ON: repeat wrong questions in review rounds until 100% mastered
  const [practiceUntilMastered, setPracticeUntilMastered] = useState(true);

  // Active play state
  const [sessionQuestions, setSessionQuestions] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answerState, setAnswerState] = useState(null);
  const [isRevealed, setIsRevealed] = useState(false);
  const [isTimedOut, setIsTimedOut] = useState(false);
  const [isAutoTransitioning, setIsAutoTransitioning] = useState(false);
  const [timeLeft, setTimeLeft] = useState(0);
  // First-attempt results (sent to POST /api/attempts so Reports reflect true difficulty)
  const [recordedAnswers, setRecordedAnswers] = useState([]);
  // Result of the question just answered (accurate across Round 1 and retry rounds)
  const [latestQuestionResult, setLatestQuestionResult] = useState(null);

  // Mastery retry-round state
  const [roundNumber, setRoundNumber] = useState(1);
  const [isManualWrongRetry, setIsManualWrongRetry] = useState(false);
  const [roundTransition, setRoundTransition] = useState(null); // { wrongCount, nextRound, questions }
  const [masteredInSession, setMasteredInSession] = useState(false);

  // Finish / persistence state
  const [isSubmittingAttempt, setIsSubmittingAttempt] = useState(false);
  const [savedAttempt, setSavedAttempt] = useState(null);
  const [attemptError, setAttemptError] = useState('');
  const [reviewFilter, setReviewFilter] = useState('all');

  // Refs to prevent timer resets, double-skipping & duplicate submissions
  const startedAtRef = useRef(null);
  const finishedAtRef = useRef(null);
  const questionStartTimeRef = useRef(0);
  const questionHandledRef = useRef(false);
  const questionAdvancingRef = useRef(false);
  const autoAdvanceTimerRef = useRef(null);
  const answerStateRef = useRef(null);
  const recordedAnswersRef = useRef([]);
  const wrongQueueRef = useRef([]);
  const rawQuestionsByIdRef = useRef(new Map());
  const roundNumberRef = useRef(1);
  const hasSubmittedAttemptRef = useRef(false);
  const answersScrollRef = useRef(null);

  const clearAutoAdvanceTimer = useCallback(() => {
    if (autoAdvanceTimerRef.current !== null) {
      window.clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
  }, []);

  // Ensure any pending auto-advance timeout is cleared on unmount
  useEffect(() => () => clearAutoAdvanceTimer(), [clearAutoAdvanceTimer]);

  const updateAnswerState = useCallback((nextValue) => {
    answerStateRef.current = nextValue;
    setAnswerState(nextValue);
  }, []);

  useEffect(() => {
    const fetchQuiz = async () => {
      setLoading(true);
      setLoadError('');
      try {
        const data = await api.getQuiz(id);
        setQuiz(data);
        rawQuestionsByIdRef.current = new Map(
          (data.questions || []).map((q) => [q.id, q])
        );
        setSessionSettings({
          shuffle_questions: Boolean(data.settings_json?.shuffle_questions),
          shuffle_options: Boolean(data.settings_json?.shuffle_options),
          show_answer_mode: data.settings_json?.show_answer_mode || 'instant',
        });
      } catch (err) {
        setLoadError(err.message || 'Không tìm thấy bộ đề.');
      } finally {
        setLoading(false);
      }
    };
    fetchQuiz();
  }, [id]);

  const currentQuestion = sessionQuestions[currentIndex] || null;
  const totalQuestions = sessionQuestions.length;
  const isCurrentQuestionUnlimited =
    disableTimeLimit || !currentQuestion || Number(currentQuestion.time_limit) <= 0;
  const isLockedPlayViewport = phase === 'playing' && Boolean(currentQuestion || roundTransition);

  // Lock body scroll while actively playing so only the answers container scrolls
  useEffect(() => {
    if (!isLockedPlayViewport) return undefined;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [isLockedPlayViewport]);

  // Reset answers scroll position to top whenever moving to a new question
  useEffect(() => {
    if (answersScrollRef.current) {
      answersScrollRef.current.scrollTop = 0;
    }
  }, [currentQuestion?.id, currentIndex, roundNumber]);

  const submitAttemptToBackend = useCallback(async (quizId, finalAnswers) => {
    if (hasSubmittedAttemptRef.current) return;
    hasSubmittedAttemptRef.current = true;
    setIsSubmittingAttempt(true);
    setAttemptError('');

    const total = finalAnswers.length;
    const score = finalAnswers.filter((item) => item.is_correct).length;
    const accuracyRate = total > 0 ? Number(((score / total) * 100).toFixed(2)) : 0;

    const payload = {
      quiz_id: Number(quizId),
      started_at: startedAtRef.current || new Date().toISOString(),
      finished_at: finishedAtRef.current || new Date().toISOString(),
      score,
      total_questions: total,
      accuracy_rate: accuracyRate,
      attempt_answers: finalAnswers.map((item) => ({
        question_id: item.question_id,
        user_answer_json: item.user_answer_json,
        is_correct: item.is_correct,
        time_spent_seconds: item.time_spent_seconds,
      })),
    };

    try {
      const saved = await api.createAttempt(payload);
      setSavedAttempt(saved);
    } catch (err) {
      hasSubmittedAttemptRef.current = false;
      setAttemptError(err.message || 'Không thể lưu kết quả lên máy chủ.');
    } finally {
      setIsSubmittingAttempt(false);
    }
  }, []);

  const finishQuiz = useCallback(
    (finalAnswers, didMasterAll = false) => {
      clearAutoAdvanceTimer();
      finishedAtRef.current = new Date().toISOString();
      setIsAutoTransitioning(false);
      setRoundTransition(null);
      setMasteredInSession(didMasterAll);
      setPhase('finished');
      setReviewFilter('all');
      submitAttemptToBackend(id, finalAnswers);
    },
    [clearAutoAdvanceTimer, id, submitAttemptToBackend]
  );

  const launchRetryRound = useCallback(
    (wrongRawQuestions, nextRound) => {
      clearAutoAdvanceTimer();
      if (!wrongRawQuestions || wrongRawQuestions.length === 0) {
        finishQuiz(recordedAnswersRef.current, true);
        return;
      }

      const preparedRetry = prepareQuizSession(wrongRawQuestions, sessionSettings);
      const firstInitial = getInitialAnswerState(preparedRetry[0]);

      wrongQueueRef.current = [];
      roundNumberRef.current = nextRound;
      questionHandledRef.current = false;
      questionAdvancingRef.current = false;
      answerStateRef.current = firstInitial;

      setRoundTransition(null);
      setRoundNumber(nextRound);
      setSessionQuestions(preparedRetry);
      setCurrentIndex(0);
      setAnswerState(firstInitial);
      setLatestQuestionResult(null);
      setIsRevealed(false);
      setIsTimedOut(false);
      setIsAutoTransitioning(false);
      setTimeLeft(Number(preparedRetry[0].time_limit) || 0);
    },
    [clearAutoAdvanceTimer, finishQuiz, sessionSettings]
  );

  const advanceToNextQuestion = useCallback(
    (latestAnswers) => {
      clearAutoAdvanceTimer();
      if (questionAdvancingRef.current) return;
      questionAdvancingRef.current = true;

      const answersToUse = latestAnswers || recordedAnswersRef.current;
      if (currentIndex + 1 < sessionQuestions.length) {
        const nextIdx = currentIndex + 1;
        const nextQuestion = sessionQuestions[nextIdx];
        const initialAns = getInitialAnswerState(nextQuestion);
        setCurrentIndex(nextIdx);
        answerStateRef.current = initialAns;
        setAnswerState(initialAns);
        setLatestQuestionResult(null);
        setIsRevealed(false);
        setIsTimedOut(false);
        setIsAutoTransitioning(false);
        setTimeLeft(Number(nextQuestion.time_limit) || 0);
        return;
      }

      // End of current round: check if we need a retry round for wrong questions
      const pendingWrong = [...wrongQueueRef.current];
      if (practiceUntilMastered && pendingWrong.length > 0) {
        const nextRound = roundNumberRef.current + 1;
        setIsRevealed(false);
        setIsTimedOut(false);
        setIsAutoTransitioning(false);
        setLatestQuestionResult(null);
        setRoundTransition({
          wrongCount: pendingWrong.length,
          nextRound,
          questions: pendingWrong,
        });

        autoAdvanceTimerRef.current = window.setTimeout(() => {
          autoAdvanceTimerRef.current = null;
          launchRetryRound(pendingWrong, nextRound);
        }, 2000);
        return;
      }

      const masteredAll =
        practiceUntilMastered &&
        pendingWrong.length === 0 &&
        answersToUse.length > 0;
      finishQuiz(answersToUse, masteredAll);
    },
    [
      clearAutoAdvanceTimer,
      currentIndex,
      finishQuiz,
      launchRetryRound,
      practiceUntilMastered,
      sessionQuestions,
    ]
  );

  const recordQuestionOutcome = useCallback((record) => {
    setLatestQuestionResult(record);

    // Record ONLY the very first attempt of each question for POST /api/attempts & Reports
    const alreadyHasFirstAttempt = recordedAnswersRef.current.some(
      (item) => item.question_id === record.question_id
    );
    if (!alreadyHasFirstAttempt) {
      const nextFirstPass = [...recordedAnswersRef.current, record];
      recordedAnswersRef.current = nextFirstPass;
      setRecordedAnswers(nextFirstPass);
    }

    // Push wrong questions into wrongQueue for the retry round
    if (!record.is_correct) {
      const rawQ = rawQuestionsByIdRef.current.get(record.question_id);
      if (rawQ && !wrongQueueRef.current.some((item) => item.id === rawQ.id)) {
        wrongQueueRef.current = [...wrongQueueRef.current, rawQ];
      }
    }

    return recordedAnswersRef.current;
  }, []);

  const buildAnswerRecord = useCallback(
    (question, currentAns, timeSpent, timedOut, wasUnlimited = false) => {
      const evaluated = evaluateQuestionAnswer(question, currentAns);
      return {
        question_id: question.id,
        question,
        user_answer_json: evaluated.userAnswerJson,
        answerSnapshot: evaluated.answerSnapshot,
        is_correct: evaluated.isCorrect,
        time_spent_seconds: Number(timeSpent.toFixed(2)),
        timedOut,
        wasUnlimited,
      };
    },
    []
  );

  // Silent time tracking + optional countdown timer per question
  useEffect(() => {
    if (
      phase !== 'playing' ||
      roundTransition !== null ||
      !currentQuestion ||
      isRevealed ||
      isTimedOut ||
      isAutoTransitioning
    ) {
      return undefined;
    }

    questionStartTimeRef.current = performance.now();
    questionHandledRef.current = false;
    questionAdvancingRef.current = false;

    const rawLimit = Number(currentQuestion.time_limit) || 0;
    const unlimited = disableTimeLimit || rawLimit <= 0;

    if (unlimited) {
      setTimeLeft(0);
      return undefined;
    }

    setTimeLeft(rawLimit);

    const intervalId = window.setInterval(() => {
      const elapsed = (performance.now() - questionStartTimeRef.current) / 1000;
      const remaining = Math.max(0, rawLimit - elapsed);
      setTimeLeft(remaining);

      if (remaining <= 0 && !questionHandledRef.current) {
        questionHandledRef.current = true;
        window.clearInterval(intervalId);

        const record = buildAnswerRecord(
          currentQuestion,
          answerStateRef.current,
          rawLimit,
          true,
          false
        );
        recordQuestionOutcome(record);
        setIsTimedOut(true);
      }
    }, 100);

    return () => window.clearInterval(intervalId);
  }, [
    phase,
    roundNumber,
    roundTransition,
    currentIndex,
    currentQuestion,
    disableTimeLimit,
    isRevealed,
    isTimedOut,
    isAutoTransitioning,
    buildAnswerRecord,
    recordQuestionOutcome,
  ]);

  // Auto-advance after timeout
  useEffect(() => {
    if (phase !== 'playing' || !isTimedOut) {
      return undefined;
    }
    const timeoutId = window.setTimeout(() => {
      advanceToNextQuestion(recordedAnswersRef.current);
    }, 900);

    return () => window.clearTimeout(timeoutId);
  }, [phase, isTimedOut, currentIndex, advanceToNextQuestion]);

  const startSessionWithQuestions = (rawQuestions, { manualWrongRetry = false } = {}) => {
    if (!rawQuestions || rawQuestions.length === 0) return;
    clearAutoAdvanceTimer();
    const prepared = prepareQuizSession(rawQuestions, sessionSettings);
    const firstInitial = getInitialAnswerState(prepared[0]);

    startedAtRef.current = new Date().toISOString();
    finishedAtRef.current = null;
    hasSubmittedAttemptRef.current = false;
    questionHandledRef.current = false;
    questionAdvancingRef.current = false;
    recordedAnswersRef.current = [];
    wrongQueueRef.current = [];
    roundNumberRef.current = 1;
    answerStateRef.current = firstInitial;

    setSessionQuestions(prepared);
    setRecordedAnswers([]);
    setLatestQuestionResult(null);
    setRoundNumber(1);
    setIsManualWrongRetry(manualWrongRetry);
    setRoundTransition(null);
    setMasteredInSession(false);
    setCurrentIndex(0);
    setAnswerState(firstInitial);
    setIsRevealed(false);
    setIsTimedOut(false);
    setIsAutoTransitioning(false);
    setSavedAttempt(null);
    setAttemptError('');
    setTimeLeft(Number(prepared[0].time_limit) || 0);
    setPhase('playing');
  };

  const handleStartQuiz = () => {
    if (!quiz || !quiz.questions || quiz.questions.length === 0) return;
    startSessionWithQuestions(quiz.questions, { manualWrongRetry: false });
  };

  const handleRetryWrongFromResults = () => {
    const wrongRaw = recordedAnswers
      .filter((item) => !item.is_correct)
      .map((item) => rawQuestionsByIdRef.current.get(item.question_id))
      .filter(Boolean);
    if (wrongRaw.length === 0) return;
    startSessionWithQuestions(wrongRaw, { manualWrongRetry: true });
  };

  const handleCancelSession = () => {
    clearAutoAdvanceTimer();
    questionHandledRef.current = false;
    questionAdvancingRef.current = false;
    wrongQueueRef.current = [];
    setRoundTransition(null);
    setIsAutoTransitioning(false);
    setPhase('setup');
  };

  const canConfirm = useMemo(
    () => isAnswerReadyToConfirm(currentQuestion, answerState),
    [currentQuestion, answerState]
  );

  const confirmWithAnswer = useCallback(
    (overrideAnswer) => {
      const candidateAnswer =
        overrideAnswer !== undefined ? overrideAnswer : answerStateRef.current;

      if (
        !currentQuestion ||
        questionHandledRef.current ||
        isRevealed ||
        isTimedOut ||
        isAutoTransitioning ||
        !isAnswerReadyToConfirm(currentQuestion, candidateAnswer)
      ) {
        return;
      }

      questionHandledRef.current = true;
      const rawLimit = Number(currentQuestion.time_limit) || 0;
      const unlimited = disableTimeLimit || rawLimit <= 0;
      const elapsed = (performance.now() - questionStartTimeRef.current) / 1000;
      const timeSpent = unlimited
        ? Math.max(0.05, elapsed)
        : Math.min(rawLimit, Math.max(0.05, elapsed));

      const record = buildAnswerRecord(
        currentQuestion,
        candidateAnswer,
        timeSpent,
        false,
        unlimited
      );
      const nextAnswers = recordQuestionOutcome(record);

      if (sessionSettings.show_answer_mode === 'instant') {
        setIsRevealed(true);
        if (autoAdvance) {
          const delayMs = currentQuestion.type === 'mcq' ? 1200 : 1500;
          clearAutoAdvanceTimer();
          autoAdvanceTimerRef.current = window.setTimeout(() => {
            autoAdvanceTimerRef.current = null;
            advanceToNextQuestion(nextAnswers);
          }, delayMs);
        }
      } else if (autoAdvance && currentQuestion.type === 'mcq') {
        setIsAutoTransitioning(true);
        clearAutoAdvanceTimer();
        autoAdvanceTimerRef.current = window.setTimeout(() => {
          autoAdvanceTimerRef.current = null;
          advanceToNextQuestion(nextAnswers);
        }, 250);
      } else {
        advanceToNextQuestion(nextAnswers);
      }
    },
    [
      advanceToNextQuestion,
      autoAdvance,
      buildAnswerRecord,
      clearAutoAdvanceTimer,
      currentQuestion,
      disableTimeLimit,
      isAutoTransitioning,
      isRevealed,
      isTimedOut,
      recordQuestionOutcome,
      sessionSettings.show_answer_mode,
    ]
  );

  const handleConfirmAnswer = useCallback(() => {
    confirmWithAnswer();
  }, [confirmWithAnswer]);

  const handleAnswerChange = useCallback(
    (nextValue) => {
      if (isRevealed || isTimedOut || isAutoTransitioning) return;
      updateAnswerState(nextValue);

      // For single-choice MCQ with autoAdvance enabled: selecting immediately submits & auto-advances
      if (
        autoAdvance &&
        currentQuestion?.type === 'mcq' &&
        Array.isArray(nextValue) &&
        nextValue.length === 1
      ) {
        confirmWithAnswer(nextValue);
      }
    },
    [
      autoAdvance,
      confirmWithAnswer,
      currentQuestion,
      isAutoTransitioning,
      isRevealed,
      isTimedOut,
      updateAnswerState,
    ]
  );

  // Keyboard shortcuts for MCQ/Checkbox (1-8) and Enter to confirm / next
  useEffect(() => {
    if (phase !== 'playing' || roundTransition !== null || !currentQuestion) return undefined;

    const handleKeyDown = (e) => {
      const isActiveTextInput =
        (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') &&
        !e.target.disabled;
      if (isActiveTextInput) return;

      if (!isRevealed && !isTimedOut && !isAutoTransitioning) {
        if (currentQuestion.type === 'mcq' || currentQuestion.type === 'checkbox') {
          const num = Number(e.key);
          const optionCount = currentQuestion.displayOptions?.length || 0;
          if (num >= 1 && num <= optionCount) {
            e.preventDefault();
            const displayIdx = num - 1;
            const prev = Array.isArray(answerStateRef.current) ? answerStateRef.current : [];
            if (currentQuestion.type === 'mcq') {
              handleAnswerChange([displayIdx]);
            } else {
              const next = prev.includes(displayIdx)
                ? prev.filter((item) => item !== displayIdx)
                : [...prev, displayIdx].sort((a, b) => a - b);
              handleAnswerChange(next);
            }
            return;
          }
        }
        if (
          e.key === 'Enter' &&
          isAnswerReadyToConfirm(currentQuestion, answerStateRef.current)
        ) {
          e.preventDefault();
          handleConfirmAnswer();
        }
      } else if (isRevealed && e.key === 'Enter') {
        e.preventDefault();
        advanceToNextQuestion(recordedAnswersRef.current);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    phase,
    roundTransition,
    currentQuestion,
    isRevealed,
    isTimedOut,
    isAutoTransitioning,
    handleAnswerChange,
    handleConfirmAnswer,
    advanceToNextQuestion,
  ]);

  const summaryStats = useMemo(() => {
    const total = recordedAnswers.length;
    const correctCount = recordedAnswers.filter((a) => a.is_correct).length;
    const wrongCount = total - correctCount;
    const accuracyRate = total > 0 ? Math.round((correctCount / total) * 1000) / 10 : 0;
    const totalTimeSpent = recordedAnswers.reduce(
      (acc, item) => acc + (item.time_spent_seconds || 0),
      0
    );
    return { total, correctCount, wrongCount, accuracyRate, totalTimeSpent };
  }, [recordedAnswers]);

  const filteredReviewAnswers = useMemo(() => {
    return recordedAnswers
      .map((item, idx) => ({ ...item, orderIndex: idx }))
      .filter((item) => {
        if (reviewFilter === 'correct') return item.is_correct;
        if (reviewFilter === 'wrong') return !item.is_correct;
        return true;
      });
  }, [recordedAnswers, reviewFilter]);

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-12">
        <div className="h-80 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      </div>
    );
  }

  if (loadError || !quiz) {
    return (
      <div className="mx-auto max-w-xl px-6 py-16 text-center">
        <div className="rounded-2xl border border-rose-200 bg-white p-8 shadow-xs">
          <AlertCircle className="mx-auto h-10 w-10 text-rose-500" />
          <h1 className="mt-3 text-lg font-bold text-slate-900">Không thể tải bộ đề</h1>
          <p className="mt-1.5 text-sm text-slate-600">{loadError}</p>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay về trang chủ
          </button>
        </div>
      </div>
    );
  }

  if (!quiz.questions || quiz.questions.length === 0) {
    return (
      <div className="mx-auto max-w-xl px-6 py-16 text-center">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-xs">
          <FileQuestion className="mx-auto h-10 w-10 text-indigo-500" />
          <h1 className="mt-3 text-lg font-bold text-slate-900">
            Bộ đề &ldquo;{quiz.title}&rdquo; chưa có câu hỏi
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Vui lòng thêm ít nhất 1 câu hỏi trong trang soạn đề trước khi bắt đầu làm bài.
          </p>
          <div className="mt-6 flex items-center justify-center gap-3">
            <Link
              to="/"
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Về trang chủ
            </Link>
            <Link
              to={`/editor/${quiz.id}`}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700"
            >
              Đi tới trang soạn đề
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // PHASE 1: Setup Screen
  if (phase === 'setup') {
    const timedQuestions = quiz.questions.filter((q) => Number(q.time_limit) > 0);
    const totalMaxSeconds = timedQuestions.reduce(
      (sum, q) => sum + Number(q.time_limit),
      0
    );

    return (
      <div className="-mb-16 min-h-[calc(100vh-4rem)] bg-[#F4F6FB] pt-10 pb-20">
        <div className="mx-auto w-[92%] max-w-3xl px-4 sm:px-6">
          <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-xl shadow-slate-200/60">
          <div className="bg-gradient-to-br from-indigo-600 via-indigo-600 to-violet-600 px-7 py-6 text-white">
            <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-indigo-100 uppercase">
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Chuẩn bị làm bài
            </div>
            <h1 className="mt-2 text-2xl font-extrabold tracking-tight">{quiz.title}</h1>
            {quiz.description && (
              <p className="mt-1.5 text-sm leading-relaxed text-indigo-100">
                {quiz.description}
              </p>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold backdrop-blur-xs">
                <FileQuestion className="h-3.5 w-3.5" />
                {quiz.questions.length} câu hỏi
              </span>
              {disableTimeLimit || timedQuestions.length === 0 ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/20 px-3 py-1 text-xs font-semibold text-emerald-100 ring-1 ring-emerald-300/40 backdrop-blur-xs">
                  <TimerOff className="h-3.5 w-3.5" />
                  Không giới hạn thời gian
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold backdrop-blur-xs">
                  <Clock className="h-3.5 w-3.5" />
                  Giới hạn: {formatDuration(totalMaxSeconds)}
                  {timedQuestions.length < quiz.questions.length
                    ? ` (${timedQuestions.length}/${quiz.questions.length} câu có đếm ngược)`
                    : ''}
                </span>
              )}
            </div>
          </div>

          <div className="p-7">
            <div className="mb-4">
              <h2 className="text-base font-bold text-slate-900">
                Tùy chỉnh nhanh cho lượt làm bài này
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Thay đổi ở đây chỉ áp dụng cho lần làm này, không ghi đè cài đặt gốc của bộ đề.
              </p>
            </div>

            <div className="mb-4 space-y-2.5">
              <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3.5 transition hover:border-emerald-300">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-emerald-600 shadow-xs ring-1 ring-emerald-200">
                    <TimerOff className="h-4 w-4" />
                  </div>
                  <div>
                    <span className="block text-sm font-semibold text-slate-900">
                      Tắt giới hạn thời gian cho toàn bài
                    </span>
                    <span className="block text-xs text-slate-600">
                      Không hiện đồng hồ đếm ngược, không tự khóa đáp án. Thời gian làm thực tế vẫn được ghi nhận cho trang Báo cáo.
                    </span>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={disableTimeLimit}
                  onChange={(e) => setDisableTimeLimit(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 accent-emerald-600"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-indigo-200 bg-indigo-50/50 px-4 py-3.5 transition hover:border-indigo-300">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-indigo-600 shadow-xs ring-1 ring-indigo-200">
                    <Zap className="h-4 w-4" />
                  </div>
                  <div>
                    <span className="block text-sm font-semibold text-slate-900">
                      Tự động chuyển câu
                    </span>
                    <span className="block text-xs text-slate-600">
                      Chọn đáp án 1 lựa chọn (mcq) hoặc bấm Xác nhận sẽ tự chuyển câu tiếp theo (1.2s–1.5s ở chế độ xem ngay, 0.25s ở chế độ cuối bài).
                    </span>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={autoAdvance}
                  onChange={(e) => setAutoAdvance(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 accent-indigo-600"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-3.5 transition hover:border-amber-300">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-amber-600 shadow-xs ring-1 ring-amber-200">
                    <Repeat className="h-4 w-4" />
                  </div>
                  <div>
                    <span className="block text-sm font-semibold text-slate-900">
                      Luyện đến khi đúng 100%
                    </span>
                    <span className="block text-xs text-slate-600">
                      Các câu trả lời sai sẽ tự động được lặp lại ở vòng ôn cho đến khi bạn trả lời đúng 100% (Báo cáo vẫn thống kê theo lần làm đầu tiên).
                    </span>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={practiceUntilMastered}
                  onChange={(e) => setPracticeUntilMastered(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 accent-amber-600"
                />
              </label>
            </div>

            <QuizSettingsFields
              settings={sessionSettings}
              onChange={setSessionSettings}
            />

            <div className="mt-7 flex items-center justify-between gap-3 border-t border-slate-100 pt-6">
              <Link
                to="/"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-6 py-3 text-base font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                <ArrowLeft className="h-4 w-4" />
                Quay lại
              </Link>
              <button
                type="button"
                onClick={handleStartQuiz}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-7 py-3.5 text-base font-semibold text-white shadow-sm shadow-indigo-200 transition hover:bg-indigo-700"
              >
                <Play className="h-4 w-4 fill-current" />
                Bắt đầu làm bài
              </button>
            </div>
          </div>
        </div>
        </div>
      </div>
    );
  }

  // PHASE 2: Playing Question Screen (with optional Round Transition Card)
  if (phase === 'playing' && roundTransition) {
    return (
      <div className="fixed inset-0 z-40 flex h-dvh flex-col items-center justify-center overflow-hidden bg-[#F4F6FB] px-4">
        <div className="mx-auto w-[94%] max-w-2xl">
          <div className="rounded-3xl border border-amber-200 bg-white p-8 text-center shadow-xl shadow-slate-200/60 md:p-11">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-100 text-amber-600">
              <Repeat className="h-8 w-8" />
            </div>
            <span className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3.5 py-1 text-xs font-bold text-amber-700 ring-1 ring-amber-200">
              Vòng ôn tập #{roundTransition.nextRound}
            </span>
            <h2 className="mt-3 text-2xl font-extrabold text-slate-900 md:text-[26px]">
              Còn {roundTransition.wrongCount} câu làm sai — Bắt đầu vòng ôn lại cho đến khi đúng 100%!
            </h2>
            <p className="mt-2.5 text-base leading-relaxed text-slate-600">
              Hệ thống sẽ chỉ lặp lại {roundTransition.wrongCount} câu bạn vừa trả lời chưa đúng
              {sessionSettings.shuffle_questions || sessionSettings.shuffle_options
                ? ' (đã tự động xáo trộn lại)'
                : ''}
              . Tự động bắt đầu sau 2 giây...
            </p>

            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => finishQuiz(recordedAnswersRef.current, false)}
                className="rounded-xl border border-slate-200 bg-white px-6 py-3 text-sm font-semibold text-slate-600 transition hover:bg-slate-50"
              >
                Dừng & xem kết quả
              </button>
              <button
                type="button"
                onClick={() =>
                  launchRetryRound(roundTransition.questions, roundTransition.nextRound)
                }
                className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-7 py-3.5 text-base font-semibold text-white shadow-sm shadow-amber-200 transition hover:bg-amber-600"
              >
                Bắt đầu vòng ôn ngay
                <ArrowRight className="h-5 w-5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (phase === 'playing' && currentQuestion) {
    const progressPct = ((currentIndex + 1) / totalQuestions) * 100;
    const rawLimit = Number(currentQuestion.time_limit) || 0;
    const limit = rawLimit > 0 ? rawLimit : 1;
    const timePct = isCurrentQuestionUnlimited
      ? 100
      : Math.max(0, Math.min(100, (timeLeft / limit) * 100));
    const isUrgent = !isCurrentQuestionUnlimited && timeLeft <= 5 && !isRevealed;
    const isWarning =
      !isCurrentQuestionUnlimited &&
      timeLeft > 5 &&
      timeLeft <= Math.min(10, limit * 0.3) &&
      !isRevealed;
    const typeMeta = getQuestionTypeMeta(currentQuestion.type);
    const isInRetryRound = roundNumber > 1 || isManualWrongRetry;
    const remainingInRound = Math.max(1, totalQuestions - currentIndex);

    const latestAnswer = isRevealed ? latestQuestionResult : null;

    return (
      <div className="fixed inset-0 z-40 flex h-dvh flex-col overflow-hidden bg-[#F4F6FB]">
        <div className="mx-auto flex min-h-0 w-[94%] max-w-[1100px] flex-1 flex-col px-2 py-4 sm:px-4 md:py-6">
          {/* Fixed Top Section: Progress, Badges & Optional Countdown */}
          <div className="shrink-0">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3 sm:mb-4">
              <div className="min-w-0">
                <span className="block truncate text-sm font-medium text-slate-500">
                  {quiz.title}
                </span>
                <div className="mt-1 flex flex-wrap items-center gap-2.5 sm:gap-3">
                  <span className="text-xl font-bold tracking-tight text-slate-900 md:text-2xl">
                    Câu {currentIndex + 1} / {totalQuestions}
                  </span>
                  {isInRetryRound && (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900 sm:px-3.5 sm:text-sm">
                      <Repeat className="h-3.5 w-3.5" />
                      Vòng ôn câu sai • Còn {remainingInRound} câu
                    </span>
                  )}
                  <span className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-600 shadow-2xs sm:px-3.5 sm:text-sm">
                    {sessionSettings.show_answer_mode === 'instant'
                      ? 'Chế độ: Hiện đáp án ngay'
                      : 'Chế độ: Hiện cuối bài'}
                  </span>
                </div>
              </div>

              {!isCurrentQuestionUnlimited && (
                <div
                  className={`flex shrink-0 items-center gap-3 rounded-2xl border px-4 py-2 shadow-sm transition sm:px-5 sm:py-2.5 ${
                    isTimedOut
                      ? 'border-rose-300 bg-rose-50 text-rose-700'
                      : isUrgent
                        ? 'animate-pulse border-rose-300 bg-rose-50 text-rose-700'
                        : isWarning
                          ? 'border-amber-300 bg-amber-50 text-amber-700'
                          : 'border-slate-200 bg-white text-slate-800'
                  }`}
                >
                  <Timer className="h-5 w-5 sm:h-6 sm:w-6" />
                  <div className="leading-none">
                    <span className="block text-[11px] font-semibold tracking-wide uppercase opacity-75">
                      Thời gian
                    </span>
                    <span className="font-mono text-lg font-extrabold tabular-nums sm:text-xl">
                      {Math.ceil(timeLeft)}s
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Progress Bars */}
            <div
              className={`${
                isCurrentQuestionUnlimited ? 'mb-4 md:mb-5' : 'mb-2'
              } h-2.5 w-full overflow-hidden rounded-full bg-slate-200/90 sm:h-3`}
            >
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  isInRetryRound ? 'bg-amber-500' : 'bg-indigo-600'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
            {!isCurrentQuestionUnlimited && (
              <div className="mb-4 h-2 w-full overflow-hidden rounded-full bg-slate-200/80 md:mb-5">
                <div
                  className={`h-full rounded-full transition-all duration-100 ${
                    isUrgent || isTimedOut
                      ? 'bg-rose-500'
                      : isWarning
                        ? 'bg-amber-500'
                        : 'bg-emerald-500'
                  }`}
                  style={{ width: `${timePct}%` }}
                />
              </div>
            )}

            {isTimedOut && (
              <div className="mb-4 flex items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-3 text-sm font-semibold text-rose-700 shadow-xs sm:text-base">
                <Clock className="h-5 w-5 shrink-0" />
                <span>
                  Hết thời gian cho câu này! Đáp án đã bị khóa và hệ thống đang tự động chuyển câu...
                </span>
              </div>
            )}
          </div>

          {/* Question Card: Fixed Header + Scrollable Answers + Fixed Footer */}
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-3xl border border-slate-200/80 bg-white px-5 py-5 shadow-lg shadow-slate-200/60 sm:px-8 sm:py-6 md:px-10 md:py-7">
            {/* Fixed Question Type & Content */}
            <div className="shrink-0 border-b border-slate-100 pb-4 md:pb-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 sm:mb-4">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-bold sm:py-1.5 sm:text-sm ${typeMeta.badgeClass}`}
                >
                  {typeMeta.label}
                </span>
                <span className="text-xs text-slate-500 sm:text-sm">{typeMeta.playHint}</span>
              </div>

              <h2 className="max-h-[32dvh] overflow-y-auto text-xl leading-relaxed font-bold text-slate-900 sm:text-2xl md:text-[26px]">
                {currentQuestion.content}
              </h2>
            </div>

            {/* Scrollable Answers & Feedback Region */}
            <div
              ref={answersScrollRef}
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain pt-5 pb-3 pr-1 [&>*:first-child]:mt-0"
            >
              {/* Interactive 7-type answer UI */}
              <PlayQuestionRenderer
                question={currentQuestion}
                answerState={answerState}
                onChangeAnswer={handleAnswerChange}
                isRevealed={isRevealed}
                isTimedOut={isTimedOut || isAutoTransitioning}
                latestAnswer={latestAnswer}
                onEnterConfirm={handleConfirmAnswer}
              />

              {/* Instant Feedback & Explanation */}
              {isRevealed && latestAnswer && (
                <div className="mt-6 space-y-4">
                  <div
                    className={`flex items-center gap-3 rounded-2xl border px-5 py-4 text-base font-semibold ${
                      latestAnswer.is_correct
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-rose-200 bg-rose-50 text-rose-800'
                    }`}
                  >
                    {latestAnswer.is_correct ? (
                      <>
                        <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-600" />
                        <span>
                          Chính xác! Bạn hoàn thành câu này trong{' '}
                          {latestAnswer.time_spent_seconds.toFixed(1)} giây.
                        </span>
                      </>
                    ) : (
                      <>
                        <XCircle className="h-6 w-6 shrink-0 text-rose-600" />
                        <span>
                          Chưa chính xác. Hãy xem lại đáp án đúng và phần giải thích bên dưới.
                        </span>
                      </>
                    )}
                  </div>

                  {currentQuestion.explanation && (
                    <div className="rounded-2xl border border-indigo-100 bg-indigo-50/60 p-5 text-base leading-relaxed text-indigo-950">
                      <div className="mb-1.5 flex items-center gap-2 font-bold text-indigo-700">
                        <Lightbulb className="h-5 w-5" />
                        Giải thích chi tiết
                      </div>
                      <p>{currentQuestion.explanation}</p>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Fixed Action Footer */}
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 sm:gap-4 sm:pt-5">
              <button
                type="button"
                onClick={handleCancelSession}
                className="rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 sm:px-7 sm:py-3.5 sm:text-base"
              >
                Hủy lượt làm
              </button>

              {!isRevealed ? (
                autoAdvance && currentQuestion.type === 'mcq' ? (
                  <span className="inline-flex items-center gap-2 rounded-xl bg-indigo-50 px-4 py-2.5 text-xs font-semibold text-indigo-700 sm:px-5 sm:py-3 sm:text-sm">
                    <Zap className="h-4 w-4 shrink-0" />
                    {isAutoTransitioning
                      ? 'Đang chuyển câu...'
                      : 'Chọn 1 đáp án để tự động chuyển câu'}
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={!canConfirm || isTimedOut || isAutoTransitioning}
                    onClick={handleConfirmAnswer}
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-sm shadow-indigo-200 transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none sm:px-7 sm:py-3.5 sm:text-base"
                  >
                    Xác nhận đáp án
                    <ArrowRight className="h-5 w-5" />
                  </button>
                )
              ) : (
                <div className="flex items-center gap-3 sm:gap-4">
                  {autoAdvance && (
                    <span className="hidden text-sm font-medium text-slate-500 sm:inline">
                      Tự động chuyển sau {currentQuestion.type === 'mcq' ? '1.2s' : '1.5s'}...
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => advanceToNextQuestion(recordedAnswersRef.current)}
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-sm shadow-indigo-200 transition hover:bg-indigo-700 sm:px-7 sm:py-3.5 sm:text-base"
                  >
                    {currentIndex + 1 < totalQuestions
                      ? 'Câu tiếp theo'
                      : practiceUntilMastered && wrongQueueRef.current.length > 0
                        ? `Ôn ${wrongQueueRef.current.length} câu sai`
                        : 'Xem kết quả'}
                    <ArrowRight className="h-5 w-5" />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // PHASE 3: Results & Detailed Review Screen
  const circleRadius = 46;
  const circleCircumference = 2 * Math.PI * circleRadius;
  const strokeDashoffset =
    circleCircumference - (summaryStats.accuracyRate / 100) * circleCircumference;

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#F4F6FB] py-8 md:py-10">
      <div className="mx-auto w-[92%] max-w-[1100px] px-2 sm:px-4">
        <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-lg shadow-slate-200/60">
        <div className="bg-gradient-to-r from-indigo-600 to-violet-600 px-7 py-6 text-white">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wider text-indigo-100 uppercase">
                <Trophy className="h-4 w-4" />
                Hoàn thành bài làm
              </span>
              <h1 className="mt-1 text-2xl font-extrabold">{quiz.title}</h1>
            </div>

            {isSubmittingAttempt ? (
              <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-medium">
                Đang lưu kết quả...
              </span>
            ) : savedAttempt ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/20 px-3 py-1 text-xs font-semibold text-emerald-100 ring-1 ring-emerald-300/40">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Đã lưu kết quả (#{savedAttempt.id})
              </span>
            ) : attemptError ? (
              <button
                type="button"
                onClick={() => submitAttemptToBackend(id, recordedAnswers)}
                className="rounded-full bg-rose-500 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-600"
              >
                Lỗi lưu • Nhấn thử lại
              </button>
            ) : null}
          </div>
        </div>

        <div className="p-7">
          {masteredInSession && roundNumber > 1 && (
            <div className="mb-5 flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-4 text-emerald-900">
              <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              <div>
                <p className="text-base font-bold">
                  Xuất sắc! Bạn đã luyện đến khi trả lời đúng 100% toàn bộ câu hỏi sau {roundNumber} vòng!
                </p>
                <p className="mt-0.5 text-xs text-emerald-800">
                  Điểm số và dữ liệu gửi lên trang Báo cáo bên dưới được ghi nhận theo lần trả lời đầu tiên ({summaryStats.correctCount}/{summaryStats.total}) để phản ánh đúng các câu bạn cần chú ý.
                </p>
              </div>
            </div>
          )}

          {attemptError && (
            <div className="mb-5 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{attemptError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-12">
            <div className="flex flex-col items-center justify-center md:col-span-4">
              <div className="relative flex h-32 w-32 items-center justify-center">
                <svg className="h-32 w-32 -rotate-90" viewBox="0 0 112 112">
                  <circle
                    cx="56"
                    cy="56"
                    r={circleRadius}
                    fill="none"
                    stroke="#e2e8f0"
                    strokeWidth="10"
                  />
                  <circle
                    cx="56"
                    cy="56"
                    r={circleRadius}
                    fill="none"
                    stroke={summaryStats.accuracyRate >= 70 ? '#10b981' : '#6366f1'}
                    strokeWidth="10"
                    strokeLinecap="round"
                    strokeDasharray={circleCircumference}
                    strokeDashoffset={strokeDashoffset}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-2xl font-extrabold text-slate-900">
                    {summaryStats.accuracyRate}%
                  </span>
                  <span className="text-[11px] font-medium text-slate-500">Tỷ lệ đúng</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3 md:col-span-8">
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                <span className="block text-xs font-medium text-slate-500">Điểm số</span>
                <span className="mt-1 block text-2xl font-extrabold text-indigo-600">
                  {summaryStats.correctCount} / {summaryStats.total}
                </span>
                <span className="mt-0.5 block text-xs text-slate-500">câu trả lời đúng</span>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                <span className="block text-xs font-medium text-slate-500">Chính xác</span>
                <span className="mt-1 block text-2xl font-extrabold text-emerald-600">
                  {summaryStats.accuracyRate}%
                </span>
                <span className="mt-0.5 block text-xs text-slate-500">
                  {summaryStats.wrongCount} câu chưa đúng
                </span>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                <span className="block text-xs font-medium text-slate-500">Tổng thời gian</span>
                <span className="mt-1 block text-xl font-extrabold text-slate-900">
                  {formatDuration(summaryStats.totalTimeSpent)}
                </span>
                <span className="mt-0.5 block text-xs text-slate-500">
                  TB{' '}
                  {summaryStats.total > 0
                    ? (summaryStats.totalTimeSpent / summaryStats.total).toFixed(1)
                    : 0}
                  s / câu
                </span>
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 pt-5">
            <Link
              to="/"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <Home className="h-4 w-4" />
              Về trang chủ
            </Link>
            <Link
              to="/reports"
              className="inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm font-semibold text-indigo-700 transition hover:bg-indigo-100"
            >
              <BarChart3 className="h-4 w-4" />
              Xem báo cáo
            </Link>
            {summaryStats.wrongCount > 0 && !masteredInSession && (
              <button
                type="button"
                onClick={handleRetryWrongFromResults}
                className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-semibold text-white shadow-sm shadow-amber-200 transition hover:bg-amber-600"
              >
                <Repeat className="h-4 w-4" />
                Làm lại {summaryStats.wrongCount} câu sai
              </button>
            )}
            <button
              type="button"
              onClick={() => setPhase('setup')}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700"
            >
              <RotateCcw className="h-4 w-4" />
              Làm lại bộ đề
            </button>
          </div>
        </div>
      </div>

      {/* Detailed Review */}
      <section className="mt-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Xem lại chi tiết từng câu hỏi
            </h2>
            <p className="text-xs text-slate-500">
              Đối chiếu đáp án đã chọn, đáp án đúng và giải thích cho toàn bộ bài làm.
            </p>
          </div>

          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
            {[
              { key: 'all', label: `Tất cả (${summaryStats.total})` },
              { key: 'correct', label: `Đúng (${summaryStats.correctCount})` },
              { key: 'wrong', label: `Sai (${summaryStats.wrongCount})` },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setReviewFilter(tab.key)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  reviewFilter === tab.key
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-4">
          {filteredReviewAnswers.map((item) => {
            const { question, is_correct, time_spent_seconds, timedOut } = item;
            const typeMeta = getQuestionTypeMeta(question.type);

            return (
              <article
                key={`${question.id}-${item.orderIndex}`}
                className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex h-6 items-center rounded-lg bg-slate-900 px-2.5 text-xs font-bold text-white">
                      Câu {item.orderIndex + 1}
                    </span>
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${typeMeta.badgeClass}`}
                    >
                      {typeMeta.shortLabel}
                    </span>
                    {is_correct ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Chính xác
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700">
                        <XCircle className="h-3.5 w-3.5" />
                        Chưa chính xác
                      </span>
                    )}
                    {timedOut && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
                        <Clock className="h-3.5 w-3.5" />
                        Hết giờ
                      </span>
                    )}
                  </div>

                  <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                    <Timer className="h-3.5 w-3.5" />
                    Thời gian: {time_spent_seconds.toFixed(1)}s
                    {!item.wasUnlimited && Number(question.time_limit) > 0
                      ? ` / ${question.time_limit}s`
                      : ''}
                  </span>
                </div>

                <h3 className="mt-3 text-base leading-relaxed font-bold text-slate-900">
                  {question.content}
                </h3>

                <PlayReviewBody item={item} />

                {question.explanation && (
                  <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-indigo-100 bg-indigo-50/60 p-3.5 text-sm leading-relaxed text-indigo-950">
                    <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
                    <div>
                      <span className="font-semibold text-indigo-800">Giải thích: </span>
                      {question.explanation}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </section>
      </div>
    </div>
  );
}
