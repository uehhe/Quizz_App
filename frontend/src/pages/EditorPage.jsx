import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Lightbulb,
  Pencil,
  Play,
  Plus,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { api } from '../api/client';
import ConfirmModal from '../components/ConfirmModal';
import DocxImportModal from '../components/DocxImportModal';
import QuestionFormModal from '../components/QuestionFormModal';
import QuestionPreviewBody from '../components/QuestionPreviewBody';
import QuizSettingsFields from '../components/QuizSettingsFields';
import { getQuestionTypeMeta } from '../utils/shuffle';

export default function EditorPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const fileInputRef = useRef(null);
  const isSavingQuizRef = useRef(false);
  const isSavingQuestionRef = useRef(false);

  const [quiz, setQuiz] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Editable quiz metadata + settings
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [settings, setSettings] = useState({
    shuffle_questions: false,
    shuffle_options: false,
    show_answer_mode: 'instant',
  });
  const [isSavingQuiz, setIsSavingQuiz] = useState(false);
  const [saveNotice, setSaveNotice] = useState('');
  const [saveError, setSaveError] = useState('');

  // Excel / CSV import state
  const [isImporting, setIsImporting] = useState(false);
  const [importFeedback, setImportFeedback] = useState(null); // { type: 'success'|'error', message, details: [] }
  const [isDocxImportOpen, setIsDocxImportOpen] = useState(false);

  // Question modal state
  const [isQuestionModalOpen, setIsQuestionModalOpen] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState(null);
  const [isSavingQuestion, setIsSavingQuestion] = useState(false);

  // Delete question confirm state
  const [questionToDelete, setQuestionToDelete] = useState(null);
  const [isDeletingQuestion, setIsDeletingQuestion] = useState(false);

  const loadQuiz = async () => {
    setLoading(true);
    setLoadError('');
    try {
      const data = await api.getQuiz(id);
      setQuiz(data);
      setTitle(data.title || '');
      setDescription(data.description || '');
      setSettings({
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

  useEffect(() => {
    loadQuiz();
  }, [id]);

  const handleSaveQuizMeta = async (e) => {
    e.preventDefault();
    if (isSavingQuizRef.current) return;
    setSaveError('');
    setSaveNotice('');

    if (!title.trim()) {
      setSaveError('Tên bộ đề không được để trống.');
      return;
    }

    isSavingQuizRef.current = true;
    setIsSavingQuiz(true);
    try {
      const updated = await api.updateQuiz(id, {
        title: title.trim(),
        description: description.trim(),
        settings_json: settings,
      });
      setQuiz(updated);
      setTitle(updated.title || '');
      setDescription(updated.description || '');
      setSaveNotice('Đã lưu thông tin và cài đặt bộ đề.');
      setTimeout(() => setSaveNotice(''), 3000);
    } catch (err) {
      setSaveError(err.message || 'Không thể lưu thay đổi.');
    } finally {
      isSavingQuizRef.current = false;
      setIsSavingQuiz(false);
    }
  };

  const handleDownloadTemplate = () => {
    window.location.href = api.getExcelTemplateUrl();
  };

  const handleExcelFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsImporting(true);
    setImportFeedback(null);
    try {
      const result = await api.importExcel(id, file);
      try {
        const refreshed = await api.getQuiz(id);
        setQuiz(refreshed);
        setDescription(refreshed.description || '');
      } catch {
        setQuiz((prev) => ({
          ...prev,
          questions: mergeUniqueQuestions(prev.questions, result.questions || []),
        }));
      }
      setImportFeedback({
        type: 'success',
        message: `Đã nhập thành công ${result.imported_count} câu hỏi từ "${file.name}"${
          result.skipped_count > 0 ? ` (bỏ qua ${result.skipped_count} dòng lỗi)` : ''
        }.`,
        details: result.errors || [],
      });
    } catch (err) {
      setImportFeedback({
        type: 'error',
        message: err.message || 'Không thể nhập file Excel/CSV.',
        details: [],
      });
    } finally {
      setIsImporting(false);
    }
  };

  const handleOpenAddQuestion = () => {
    setEditingQuestion(null);
    setIsQuestionModalOpen(true);
  };

  const handleOpenEditQuestion = (question) => {
    setEditingQuestion(question);
    setIsQuestionModalOpen(true);
  };

  const mergeUniqueQuestions = (existing = [], incoming = []) => {
    const byId = new Map(existing.map((q) => [q.id, q]));
    for (const q of incoming) {
      byId.set(q.id, q);
    }
    return Array.from(byId.values());
  };

  const handleSaveQuestion = async (payload) => {
    if (isSavingQuestionRef.current) return;
    isSavingQuestionRef.current = true;
    setIsSavingQuestion(true);
    try {
      if (editingQuestion) {
        const updated = await api.updateQuestion(editingQuestion.id, payload);
        setQuiz((prev) => ({
          ...prev,
          questions: prev.questions.map((q) => (q.id === updated.id ? updated : q)),
        }));
      } else {
        const created = await api.createQuestion(id, payload);
        setQuiz((prev) => ({
          ...prev,
          questions: mergeUniqueQuestions(prev.questions, [created]),
        }));
      }
      setIsQuestionModalOpen(false);
      setEditingQuestion(null);
    } finally {
      isSavingQuestionRef.current = false;
      setIsSavingQuestion(false);
    }
  };

  const handleConfirmDeleteQuestion = async () => {
    if (!questionToDelete) return;
    setIsDeletingQuestion(true);
    try {
      await api.deleteQuestion(questionToDelete.id);
      setQuiz((prev) => ({
        ...prev,
        questions: prev.questions.filter((q) => q.id !== questionToDelete.id),
      }));
      setQuestionToDelete(null);
    } catch (err) {
      setSaveError(err.message || 'Không thể xóa câu hỏi.');
      setQuestionToDelete(null);
    } finally {
      setIsDeletingQuestion(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-6 py-10">
        <div className="h-8 w-48 animate-pulse rounded-lg bg-slate-200" />
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="h-96 animate-pulse rounded-2xl border border-slate-200 bg-white lg:col-span-5" />
          <div className="h-96 animate-pulse rounded-2xl border border-slate-200 bg-white lg:col-span-7" />
        </div>
      </div>
    );
  }

  if (loadError || !quiz) {
    return (
      <div className="mx-auto max-w-2xl px-6 py-16 text-center">
        <div className="rounded-2xl border border-rose-200 bg-white p-8 shadow-xs">
          <AlertCircle className="mx-auto h-10 w-10 text-rose-500" />
          <h1 className="mt-3 text-lg font-bold text-slate-900">
            Không thể mở trang soạn đề
          </h1>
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

  const questions = quiz.questions || [];

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      {/* Header bar */}
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <Link
            to="/"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 shadow-xs transition hover:bg-slate-50 hover:text-slate-900"
            title="Quay lại danh sách bộ đề"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <span className="block text-xs font-semibold tracking-wide text-indigo-600 uppercase">
              Trang soạn đề
            </span>
            <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
              {quiz.title}
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {questions.length > 0 ? (
            <Link
              to={`/play/${quiz.id}`}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-700"
            >
              <Play className="h-4 w-4 fill-current" />
              Làm bài ngay ({questions.length} câu)
            </Link>
          ) : (
            <span className="rounded-xl border border-slate-200 bg-slate-100 px-4 py-2.5 text-sm font-medium text-slate-500">
              Thêm ít nhất 1 câu để làm bài
            </span>
          )}
        </div>
      </div>

      {/* Main 2-column desktop workspace */}
      <div className="mt-7 grid grid-cols-1 items-start gap-7 lg:grid-cols-12">
        {/* Left Column: Quiz Settings & Info */}
        <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs lg:sticky lg:top-24 lg:col-span-5">
          <h2 className="text-base font-bold text-slate-900">
            Thông tin & Cài đặt mặc định
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Cấu hình này sẽ được tự động nạp mỗi khi bạn bắt đầu làm bài.
          </p>

          <form onSubmit={handleSaveQuizMeta} className="mt-5 space-y-5">
            {saveError && (
              <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{saveError}</span>
              </div>
            )}

            {saveNotice && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-700">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{saveNotice}</span>
              </div>
            )}

            <div>
              <label
                htmlFor="editor-quiz-title"
                className="mb-1.5 block text-sm font-semibold text-slate-800"
              >
                Tên bộ đề <span className="text-rose-500">*</span>
              </label>
              <input
                id="editor-quiz-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="editor-quiz-description"
                className="mb-1.5 block text-sm font-semibold text-slate-800"
              >
                Mô tả
              </label>
              <textarea
                id="editor-quiz-description"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Nhập mô tả ngắn cho bộ đề..."
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
              />
            </div>

            <div className="border-t border-slate-100 pt-4">
              <QuizSettingsFields settings={settings} onChange={setSettings} />
            </div>

            <button
              type="submit"
              disabled={isSavingQuiz}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {isSavingQuiz ? 'Đang lưu...' : 'Lưu thông tin bộ đề'}
            </button>
          </form>
        </section>

        {/* Right Column: Question List, Import Excel/CSV & CRUD */}
        <section className="lg:col-span-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Danh sách câu hỏi ({questions.length})
              </h2>
              <p className="text-xs text-slate-500">
                Hỗ trợ đầy đủ 6 dạng câu hỏi & nhập hàng loạt từ Excel / CSV.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-xs transition hover:border-slate-300 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5 text-emerald-600" />
                Tải file mẫu
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.csv"
                onChange={handleExcelFileChange}
                className="hidden"
              />
              <button
                type="button"
                disabled={isImporting}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 shadow-xs transition hover:bg-emerald-100 disabled:opacity-50"
              >
                {isImporting ? (
                  <FileSpreadsheet className="h-3.5 w-3.5 animate-pulse" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                {isImporting ? 'Đang import...' : 'Import Excel/CSV'}
              </button>

              <button
                type="button"
                onClick={() => setIsDocxImportOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 shadow-xs transition hover:bg-blue-100"
              >
                <FileText className="h-3.5 w-3.5" />
                Import Word (.docx)
              </button>

              <button
                type="button"
                onClick={handleOpenAddQuestion}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700"
              >
                <Plus className="h-4 w-4" />
                Thêm câu hỏi
              </button>
            </div>
          </div>

          {/* Import Result Alert */}
          {importFeedback && (
            <div
              className={`mb-4 rounded-2xl border px-4 py-3 text-sm ${
                importFeedback.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-rose-200 bg-rose-50 text-rose-700'
              }`}
            >
              <div className="flex items-start gap-2">
                {importFeedback.type === 'success' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                <div className="flex-1">
                  <p className="font-semibold">{importFeedback.message}</p>
                  {importFeedback.details?.length > 0 && (
                    <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-xs">
                      {importFeedback.details.slice(0, 5).map((detail, i) => (
                        <li key={i}>{detail}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          )}

          {questions.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
              <p className="text-base font-semibold text-slate-800">
                Bộ đề này chưa có câu hỏi nào
              </p>
              <p className="mt-1.5 text-sm text-slate-500">
                Thêm câu hỏi thủ công hoặc tải file mẫu Excel rồi Import hàng loạt ngay.
              </p>
              <button
                type="button"
                onClick={handleOpenAddQuestion}
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700"
              >
                <Plus className="h-4 w-4" />
                Thêm câu hỏi đầu tiên
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {questions.map((question, index) => {
                const typeMeta = getQuestionTypeMeta(question.type);

                return (
                  <article
                    key={question.id}
                    className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs transition hover:border-slate-300"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-lg bg-slate-900 px-2 text-xs font-bold text-white">
                          Câu {index + 1}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${typeMeta.badgeClass}`}
                        >
                          {typeMeta.label}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            Number(question.time_limit) <= 0
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-amber-50 text-amber-700'
                          }`}
                        >
                          <Clock className="h-3.5 w-3.5" />
                          {Number(question.time_limit) <= 0
                            ? 'Không giới hạn'
                            : `${question.time_limit} giây`}
                        </span>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenEditQuestion(question)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Sửa
                        </button>
                        <button
                          type="button"
                          onClick={() => setQuestionToDelete(question)}
                          className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                          title="Xóa câu hỏi"
                          aria-label={`Xóa câu hỏi ${index + 1}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <p className="mt-3 text-sm leading-relaxed font-semibold text-slate-900">
                      {question.content}
                    </p>

                    <QuestionPreviewBody question={question} />

                    {question.explanation && (
                      <div className="mt-3.5 flex items-start gap-2 rounded-xl border border-indigo-100 bg-indigo-50/50 px-3.5 py-2.5 text-xs leading-relaxed text-indigo-900">
                        <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
                        <div>
                          <span className="font-semibold">Giải thích: </span>
                          {question.explanation}
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Add / Edit Question Modal */}
      <QuestionFormModal
        isOpen={isQuestionModalOpen}
        initialQuestion={editingQuestion}
        isSaving={isSavingQuestion}
        onSave={handleSaveQuestion}
        onClose={() => {
          setIsQuestionModalOpen(false);
          setEditingQuestion(null);
        }}
      />

      {/* Delete Question Modal */}
      <ConfirmModal
        isOpen={Boolean(questionToDelete)}
        title="Xóa câu hỏi này?"
        message="Bạn có chắc chắn muốn xóa câu hỏi này khỏi bộ đề không? Hành động này không thể hoàn tác."
        confirmLabel="Xóa câu hỏi"
        isLoading={isDeletingQuestion}
        onConfirm={handleConfirmDeleteQuestion}
        onCancel={() => setQuestionToDelete(null)}
      />

      {/* Import Word (.docx) Modal */}
      <DocxImportModal
        isOpen={isDocxImportOpen}
        mode="append"
        quizId={quiz.id}
        quizTitle={quiz.title}
        onSuccess={async (saved) => {
          setIsDocxImportOpen(false);
          try {
            const refreshed = await api.getQuiz(id);
            setQuiz(refreshed);
            setDescription(refreshed.description || '');
          } catch {
            setQuiz((prev) => ({
              ...prev,
              questions: mergeUniqueQuestions(prev.questions, saved.questions || []),
            }));
          }
          setImportFeedback({
            type: 'success',
            message: `Đã import thành công ${saved.imported_count} câu hỏi từ file Word (.docx) vào bộ đề.`,
            details: [],
          });
        }}
        onClose={() => setIsDocxImportOpen(false)}
      />
    </div>
  );
}
