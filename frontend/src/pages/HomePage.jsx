import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  Calendar,
  Eye,
  FileQuestion,
  FileText,
  Layers,
  Pencil,
  Play,
  Plus,
  Search,
  Shuffle,
  Trash2,
  X,
  AlertCircle,
  Trophy,
} from 'lucide-react';
import { api } from '../api/client';
import ConfirmModal from '../components/ConfirmModal';
import DocxImportModal from '../components/DocxImportModal';
import QuizSettingsFields from '../components/QuizSettingsFields';
import { formatDateVi } from '../utils/shuffle';

const DEFAULT_SETTINGS = {
  shuffle_questions: false,
  shuffle_options: false,
  show_answer_mode: 'instant',
};

export default function HomePage() {
  const navigate = useNavigate();
  const [quizzes, setQuizzes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // Create quiz modal state
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createTitle, setCreateTitle] = useState('');
  const [createDescription, setCreateDescription] = useState('');
  const [createSettings, setCreateSettings] = useState(DEFAULT_SETTINGS);
  const [createError, setCreateError] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const isCreatingRef = useRef(false);

  // Delete modal state
  const [quizToDelete, setQuizToDelete] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Import Word (.docx) modal state
  const [isDocxImportOpen, setIsDocxImportOpen] = useState(false);

  const loadQuizzes = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getQuizzes();
      setQuizzes(data);
    } catch (err) {
      setError(err.message || 'Không thể tải danh sách bộ đề.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadQuizzes();
  }, []);

  const filteredQuizzes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = q
      ? quizzes.filter(
          (quiz) =>
            (quiz.title || '').toLowerCase().includes(q) ||
            (quiz.description || '').toLowerCase().includes(q)
        )
      : [...quizzes];

    return list.sort((a, b) =>
      (a.title || '').localeCompare(b.title || '', 'vi', {
        numeric: true,
        sensitivity: 'base',
      })
    );
  }, [quizzes, searchQuery]);

  const totalQuestions = useMemo(
    () => quizzes.reduce((acc, q) => acc + (q.question_count || 0), 0),
    [quizzes]
  );

  const totalAttempts = useMemo(
    () => quizzes.reduce((acc, q) => acc + (q.attempt_count || 0), 0),
    [quizzes]
  );

  const openCreateModal = () => {
    setCreateTitle('');
    setCreateDescription('');
    setCreateSettings(DEFAULT_SETTINGS);
    setCreateError('');
    setIsCreateOpen(true);
  };

  const handleCreateQuiz = async (e) => {
    e.preventDefault();
    if (isCreatingRef.current) return;
    setCreateError('');
    if (!createTitle.trim()) {
      setCreateError('Vui lòng nhập tên bộ đề.');
      return;
    }

    isCreatingRef.current = true;
    setIsCreating(true);
    try {
      const created = await api.createQuiz({
        title: createTitle.trim(),
        description: createDescription.trim(),
        settings_json: createSettings,
      });
      setIsCreateOpen(false);
      navigate(`/editor/${created.id}`);
    } catch (err) {
      setCreateError(err.message || 'Không thể tạo bộ đề mới.');
    } finally {
      isCreatingRef.current = false;
      setIsCreating(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!quizToDelete) return;
    setIsDeleting(true);
    try {
      await api.deleteQuiz(quizToDelete.id);
      setQuizzes((prev) => prev.filter((item) => item.id !== quizToDelete.id));
      setQuizToDelete(null);
    } catch (err) {
      setError(err.message || 'Không thể xóa bộ đề.');
      setQuizToDelete(null);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      {/* Top Hero & Action Bar */}
      <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Thư viện bộ đề của bạn
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Tạo bộ câu hỏi cá nhân, tùy chỉnh chế độ xáo trộn và luyện tập với bộ đếm ngược.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setIsDocxImportOpen(true)}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm font-semibold text-blue-700 shadow-xs transition hover:border-blue-300 hover:bg-blue-100"
          >
            <FileText className="h-4 w-4" />
            Import Word (.docx)
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm shadow-indigo-200 transition hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Tạo bộ đề mới
          </button>
        </div>
      </div>

      {/* Quick Stats */}
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="flex items-center gap-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
            <Layers className="h-5 w-5" />
          </div>
          <div>
            <span className="block text-xs font-medium text-slate-500">Tổng bộ đề</span>
            <span className="text-xl font-bold text-slate-900">{quizzes.length}</span>
          </div>
        </div>

        <div className="flex items-center gap-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <FileQuestion className="h-5 w-5" />
          </div>
          <div>
            <span className="block text-xs font-medium text-slate-500">Tổng câu hỏi</span>
            <span className="text-xl font-bold text-slate-900">{totalQuestions}</span>
          </div>
        </div>

        <div className="flex items-center gap-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
            <Trophy className="h-5 w-5" />
          </div>
          <div>
            <span className="block text-xs font-medium text-slate-500">Lượt làm bài đã lưu</span>
            <span className="text-xl font-bold text-slate-900">{totalAttempts}</span>
          </div>
        </div>
      </div>

      {/* Search bar */}
      {quizzes.length > 0 && (
        <div className="relative mt-6">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm kiếm bộ đề theo tên hoặc mô tả..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-4 pl-10 text-sm text-slate-900 shadow-xs placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
          />
        </div>
      )}

      {/* Error banner */}
      {error && (
        <div className="mt-6 flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={loadQuizzes}
            className="rounded-lg bg-white px-3 py-1 text-xs font-semibold text-rose-700 shadow-xs ring-1 ring-rose-200 transition hover:bg-rose-100"
          >
            Thử lại
          </button>
        </div>
      )}

      {/* Quiz List */}
      {loading ? (
        <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((item) => (
            <div
              key={item}
              className="h-56 animate-pulse rounded-2xl border border-slate-200 bg-white p-6"
            >
              <div className="h-5 w-2/3 rounded bg-slate-200" />
              <div className="mt-3 h-4 w-full rounded bg-slate-100" />
              <div className="mt-2 h-4 w-4/5 rounded bg-slate-100" />
              <div className="mt-10 h-10 w-full rounded-xl bg-slate-100" />
            </div>
          ))}
        </div>
      ) : quizzes.length === 0 ? (
        <div className="mt-8 flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
            <BookOpen className="h-7 w-7" />
          </div>
          <h2 className="mt-4 text-lg font-semibold text-slate-900">
            Chưa có bộ đề nào
          </h2>
          <p className="mt-1.5 max-w-sm text-sm text-slate-500">
            Hãy tạo bộ đề đầu tiên của bạn để thêm câu hỏi và bắt đầu luyện tập ngay.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Tạo bộ đề mới
          </button>
        </div>
      ) : filteredQuizzes.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center">
          <p className="text-sm font-medium text-slate-600">
            Không tìm thấy bộ đề nào khớp với từ khóa &ldquo;{searchQuery}&rdquo;.
          </p>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {filteredQuizzes.map((quiz) => {
            const hasQuestions = quiz.question_count > 0;
            const modeLabel =
              quiz.settings_json?.show_answer_mode === 'end'
                ? 'Hiện đáp án cuối bài'
                : 'Hiện đáp án ngay';

            return (
              <article
                key={quiz.id}
                className="group flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs transition duration-200 hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-md"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">
                      <FileQuestion className="h-3.5 w-3.5" />
                      {quiz.question_count} câu hỏi
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                      <Calendar className="h-3.5 w-3.5" />
                      {formatDateVi(quiz.created_at)}
                    </span>
                  </div>

                  <h2 className="mt-3.5 line-clamp-2 text-lg font-bold text-slate-900 group-hover:text-indigo-700">
                    {quiz.title}
                  </h2>

                  <p className="mt-2 line-clamp-3 min-h-[3.75rem] text-sm leading-relaxed text-slate-600">
                    {quiz.description || 'Chưa có mô tả cho bộ đề này.'}
                  </p>

                  {/* Settings badges */}
                  <div className="mt-4 flex flex-wrap gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
                      <Eye className="h-3 w-3" />
                      {modeLabel}
                    </span>
                    {(quiz.settings_json?.shuffle_questions ||
                      quiz.settings_json?.shuffle_options) && (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-violet-50 px-2.5 py-1 text-xs font-medium text-violet-700">
                        <Shuffle className="h-3 w-3" />
                        {[
                          quiz.settings_json?.shuffle_questions && 'Trộn câu',
                          quiz.settings_json?.shuffle_options && 'Trộn đáp án',
                        ]
                          .filter(Boolean)
                          .join(' & ')}
                      </span>
                    )}
                  </div>
                </div>

                {/* Action buttons */}
                <div className="mt-6 flex items-center gap-2 border-t border-slate-100 pt-4">
                  {hasQuestions ? (
                    <Link
                      to={`/play/${quiz.id}`}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700"
                    >
                      <Play className="h-4 w-4 fill-current" />
                      Bắt đầu làm bài
                    </Link>
                  ) : (
                    <button
                      type="button"
                      disabled
                      title="Cần thêm ít nhất 1 câu hỏi trước khi làm bài"
                      className="inline-flex flex-1 cursor-not-allowed items-center justify-center gap-1.5 rounded-xl bg-slate-100 px-3.5 py-2.5 text-sm font-semibold text-slate-400"
                    >
                      <Play className="h-4 w-4" />
                      Chưa có câu hỏi
                    </button>
                  )}

                  <Link
                    to={`/editor/${quiz.id}`}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
                    title="Sửa bộ đề"
                  >
                    <Pencil className="h-4 w-4" />
                    Sửa
                  </Link>

                  <button
                    type="button"
                    onClick={() => setQuizToDelete(quiz)}
                    className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white p-2.5 text-slate-500 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                    title="Xóa bộ đề"
                    aria-label={`Xóa bộ đề ${quiz.title}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Create Quiz Modal */}
      {isCreateOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          onClick={() => !isCreating && setIsCreateOpen(false)}
        >
          <div
            className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Tạo bộ đề mới</h2>
                <p className="text-xs text-slate-500">
                  Sau khi tạo, bạn sẽ được chuyển ngay sang trang soạn câu hỏi.
                </p>
              </div>
              <button
                type="button"
                disabled={isCreating}
                onClick={() => setIsCreateOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                aria-label="Đóng"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateQuiz} className="flex flex-1 flex-col overflow-hidden">
              <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
                {createError && (
                  <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{createError}</span>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="new-quiz-title"
                    className="mb-1.5 block text-sm font-semibold text-slate-800"
                  >
                    Tên bộ đề <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="new-quiz-title"
                    type="text"
                    autoFocus
                    value={createTitle}
                    onChange={(e) => setCreateTitle(e.target.value)}
                    placeholder="Ví dụ: Ôn tập SQL & Cơ sở dữ liệu"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="new-quiz-desc"
                    className="mb-1.5 block text-sm font-semibold text-slate-800"
                  >
                    Mô tả ngắn
                  </label>
                  <textarea
                    id="new-quiz-desc"
                    rows={2}
                    value={createDescription}
                    onChange={(e) => setCreateDescription(e.target.value)}
                    placeholder="Mô tả mục tiêu hoặc phạm vi kiến thức của bộ đề..."
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
                  />
                </div>

                <div>
                  <h3 className="mb-2.5 text-sm font-semibold text-slate-800">
                    Cài đặt mặc định
                  </h3>
                  <QuizSettingsFields
                    settings={createSettings}
                    onChange={setCreateSettings}
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-6 py-4">
                <button
                  type="button"
                  disabled={isCreating}
                  onClick={() => setIsCreateOpen(false)}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-50"
                >
                  {isCreating ? 'Đang tạo...' : 'Tạo & Soạn câu hỏi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        isOpen={Boolean(quizToDelete)}
        title="Xóa bộ đề này?"
        message={
          quizToDelete
            ? `Bộ đề "${quizToDelete.title}" cùng toàn bộ ${quizToDelete.question_count} câu hỏi và lịch sử làm bài liên quan sẽ bị xóa vĩnh viễn.`
            : ''
        }
        confirmLabel="Xóa bộ đề"
        isLoading={isDeleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setQuizToDelete(null)}
      />

      {/* Import Word (.docx) Modal */}
      <DocxImportModal
        isOpen={isDocxImportOpen}
        mode="create"
        onSuccess={(saved) => {
          setIsDocxImportOpen(false);
          navigate(`/editor/${saved.quiz_id}`);
        }}
        onClose={() => setIsDocxImportOpen(false)}
      />
    </div>
  );
}
