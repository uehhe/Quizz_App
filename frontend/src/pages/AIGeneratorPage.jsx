import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Lightbulb,
  Loader2,
  Pencil,
  Plus,
  Save,
  Sparkles,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import QuestionFormModal from '../components/QuestionFormModal';
import QuestionPreviewBody from '../components/QuestionPreviewBody';
import QuizSettingsFields from '../components/QuizSettingsFields';
import {
  QUESTION_TYPE_LIST,
  QUESTION_TYPE_META,
  getQuestionTypeMeta,
} from '../utils/shuffle';

const API_KEY_STORAGE_KEY = 'quiz_studio_gemini_api_key';

export default function AIGeneratorPage() {
  const navigate = useNavigate();
  const fileInputRef = useRef(null);
  const isSavingQuizRef = useRef(false);

  // Gemini API Key (saved in localStorage)
  const [apiKey, setApiKey] = useState(
    () => localStorage.getItem(API_KEY_STORAGE_KEY) || ''
  );
  const [showKey, setShowKey] = useState(false);

  // Generation input state
  const [sourceText, setSourceText] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [numQuestions, setNumQuestions] = useState(6);
  const [selectedTypes, setSelectedTypes] = useState([
    'mcq',
    'checkbox',
    'fill_blank',
    'match',
  ]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generateError, setGenerateError] = useState('');
  const [generationMeta, setGenerationMeta] = useState(null);

  // Preview & edit state
  const [quizTitle, setQuizTitle] = useState('');
  const [quizDescription, setQuizDescription] = useState('');
  const [quizSettings, setQuizSettings] = useState({
    shuffle_questions: false,
    shuffle_options: true,
    show_answer_mode: 'instant',
  });
  const [previewQuestions, setPreviewQuestions] = useState([]);

  // Edit / Add preview question modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingIndex, setEditingIndex] = useState(null);

  // Save quiz state
  const [isSavingQuiz, setIsSavingQuiz] = useState(false);
  const [saveError, setSaveError] = useState('');

  const handleApiKeyChange = (val) => {
    setApiKey(val);
    if (val.trim()) {
      localStorage.setItem(API_KEY_STORAGE_KEY, val.trim());
    } else {
      localStorage.removeItem(API_KEY_STORAGE_KEY);
    }
  };

  const handleToggleType = (typeKey) => {
    setSelectedTypes((prev) => {
      if (prev.includes(typeKey)) {
        if (prev.length === 1) return prev; // Keep at least 1 selected
        return prev.filter((item) => item !== typeKey);
      }
      return [...prev, typeKey];
    });
  };

  const handleSelectAllTypes = () => {
    setSelectedTypes([...QUESTION_TYPE_LIST]);
  };

  const handleFilePicked = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      setSelectedFile(file);
      setGenerateError('');
    }
  };

  const handleGenerate = async (e) => {
    e.preventDefault();
    setGenerateError('');
    setSaveError('');

    if (!selectedFile && !sourceText.trim()) {
      setGenerateError(
        'Vui lòng nhập nội dung văn bản hoặc tải lên tài liệu (.pdf, .docx, .pptx, .txt).'
      );
      return;
    }

    setIsGenerating(true);
    try {
      const data = await api.generateWithAI({
        text: sourceText.trim(),
        file: selectedFile,
        numQuestions: Number(numQuestions) || 5,
        questionTypes: selectedTypes,
        apiKey: apiKey.trim(),
      });

      setQuizTitle(data.suggested_title || 'Bộ đề tạo bằng AI');
      setQuizDescription(data.suggested_description || '');
      setPreviewQuestions(data.questions || []);
      setGenerationMeta({
        extractedChars: data.extracted_chars,
        modelUsed: data.model_used,
      });
    } catch (err) {
      setGenerateError(err.message || 'Không thể tạo câu hỏi bằng AI.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleOpenEditPreview = (index) => {
    setEditingIndex(index);
    setIsModalOpen(true);
  };

  const handleOpenAddPreview = () => {
    setEditingIndex(null);
    setIsModalOpen(true);
  };

  const handleSaveModalQuestion = async (payload) => {
    if (editingIndex !== null) {
      setPreviewQuestions((prev) =>
        prev.map((q, idx) => (idx === editingIndex ? payload : q))
      );
    } else {
      setPreviewQuestions((prev) => [...prev, payload]);
    }
    setIsModalOpen(false);
    setEditingIndex(null);
  };

  const handleDeletePreviewQuestion = (index) => {
    setPreviewQuestions((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSaveAsQuiz = async () => {
    if (isSavingQuizRef.current) return;
    setSaveError('');
    if (!quizTitle.trim()) {
      setSaveError('Vui lòng nhập tên bộ đề trước khi lưu.');
      return;
    }
    if (previewQuestions.length === 0) {
      setSaveError('Cần có ít nhất 1 câu hỏi để lưu thành bộ đề.');
      return;
    }

    isSavingQuizRef.current = true;
    setIsSavingQuiz(true);
    try {
      const createdQuiz = await api.createQuiz({
        title: quizTitle.trim(),
        description: quizDescription.trim(),
        settings_json: quizSettings,
      });
      await api.createQuestionsBulk(createdQuiz.id, previewQuestions);
      navigate(`/editor/${createdQuiz.id}`);
    } catch (err) {
      setSaveError(err.message || 'Không thể lưu bộ đề.');
    } finally {
      isSavingQuizRef.current = false;
      setIsSavingQuiz(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
            <Sparkles className="h-3.5 w-3.5" />
            Gemini AI Quiz Generator
          </span>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Tạo bộ đề tự động từ tài liệu bằng AI
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Tải lên PDF, Word (.docx), PowerPoint (.pptx) hoặc dán văn bản, xem trước & chỉnh sửa rồi lưu thành bộ đề.
          </p>
        </div>
      </div>

      {/* Gemini API Key Bar */}
      <div className="mt-6 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Gemini API Key</h2>
              <p className="text-xs text-slate-500">
                Key được lưu cục bộ trong <code>localStorage</code> của trình duyệt. Nếu để trống, hệ thống tự dùng <code>GEMINI_API_KEY</code> trong <code>backend/.env</code>.
              </p>
            </div>
          </div>

          <div className="flex w-full max-w-md items-center gap-2">
            <div className="relative flex-1">
              <input
                type={showKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => handleApiKeyChange(e.target.value)}
                placeholder="AIzaSy... (tùy chọn nếu đã cấu hình .env)"
                className="w-full rounded-xl border border-slate-300 py-2 pr-10 pl-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-600"
                title={showKey ? 'Ẩn API Key' : 'Hiện API Key'}
              >
                {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {apiKey && (
              <button
                type="button"
                onClick={() => handleApiKeyChange('')}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Xóa
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Layout */}
      <div className="mt-6 grid grid-cols-1 items-start gap-7 lg:grid-cols-12">
        {/* Left: Input Form */}
        <form
          onSubmit={handleGenerate}
          className="space-y-5 rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs lg:col-span-5"
        >
          <h2 className="text-base font-bold text-slate-900">
            1. Nguồn tài liệu & Cấu hình
          </h2>

          {generateError && (
            <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{generateError}</span>
            </div>
          )}

          {/* File Upload Box */}
          <div>
            <span className="mb-1.5 block text-sm font-semibold text-slate-800">
              Tải lên tài liệu (PDF, DOCX, PPTX, TXT)
            </span>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,.pptx,.txt,.md"
              onChange={handleFilePicked}
              className="hidden"
            />

            {selectedFile ? (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50/60 px-4 py-3">
                <div className="flex items-center gap-2.5 overflow-hidden">
                  <FileText className="h-5 w-5 shrink-0 text-indigo-600" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-indigo-950">
                      {selectedFile.name}
                    </p>
                    <p className="text-xs text-indigo-700">
                      {(selectedFile.size / 1024).toFixed(1)} KB
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedFile(null)}
                  className="rounded-lg p-1 text-indigo-500 hover:bg-indigo-100 hover:text-indigo-800"
                  title="Bỏ chọn file"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-4 py-6 text-center transition hover:border-indigo-400 hover:bg-indigo-50/40"
              >
                <UploadCloud className="h-7 w-7 text-indigo-500" />
                <span className="mt-2 text-sm font-semibold text-slate-800">
                  Nhấn để chọn file tài liệu
                </span>
                <span className="mt-0.5 text-xs text-slate-500">
                  Hỗ trợ .pdf, .docx, .pptx, .txt, .md
                </span>
              </button>
            )}
          </div>

          {/* Direct Textarea */}
          <div>
            <label
              htmlFor="ai-source-text"
              className="mb-1.5 block text-sm font-semibold text-slate-800"
            >
              Hoặc dán trực tiếp văn bản / ghi chú bài học
            </label>
            <textarea
              id="ai-source-text"
              rows={6}
              value={sourceText}
              onChange={(e) => setSourceText(e.target.value)}
              placeholder="Dán nội dung bài giảng, đoạn tài liệu hoặc ghi chú bạn muốn AI chuyển thành câu hỏi trắc nghiệm..."
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
            />
          </div>

          {/* Number of questions */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="ai-num-questions"
                className="text-sm font-semibold text-slate-800"
              >
                Số lượng câu hỏi muốn tạo
              </label>
              <span className="rounded-lg bg-indigo-50 px-2.5 py-0.5 text-sm font-bold text-indigo-700">
                {numQuestions} câu
              </span>
            </div>
            <input
              id="ai-num-questions"
              type="range"
              min={1}
              max={20}
              value={numQuestions}
              onChange={(e) => setNumQuestions(Number(e.target.value))}
              className="w-full accent-indigo-600"
            />
            <div className="mt-1 flex justify-between text-[11px] text-slate-400">
              <span>1 câu</span>
              <span>10 câu</span>
              <span>20 câu</span>
            </div>
          </div>

          {/* Question types */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-800">
                Các dạng câu hỏi muốn tạo
              </span>
              <button
                type="button"
                onClick={handleSelectAllTypes}
                className="text-xs font-semibold text-indigo-600 hover:underline"
              >
                Chọn đủ 6 dạng
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {QUESTION_TYPE_LIST.map((typeKey) => {
                const active = selectedTypes.includes(typeKey);
                const meta = QUESTION_TYPE_META[typeKey];
                return (
                  <button
                    key={typeKey}
                    type="button"
                    onClick={() => handleToggleType(typeKey)}
                    className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
                      active
                        ? 'border-indigo-500 bg-indigo-50 text-indigo-800 ring-1 ring-indigo-500'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <span>{meta.shortLabel}</span>
                    {active && <Check className="h-3.5 w-3.5 text-indigo-600" />}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            disabled={isGenerating}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-sm shadow-indigo-200 transition hover:bg-indigo-700 disabled:opacity-60"
          >
            {isGenerating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Gemini đang phân tích & tạo câu hỏi...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Tạo câu hỏi bằng AI
              </>
            )}
          </button>
        </form>

        {/* Right: Preview & Save Panel */}
        <section className="space-y-5 lg:col-span-7">
          {previewQuestions.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-20 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
                <Sparkles className="h-7 w-7" />
              </div>
              <h2 className="mt-4 text-lg font-bold text-slate-900">
                Màn hình Xem trước & Chỉnh sửa
              </h2>
              <p className="mt-1.5 max-w-md text-sm text-slate-500">
                Sau khi bấm <strong>&ldquo;Tạo câu hỏi bằng AI&rdquo;</strong>, danh sách câu hỏi do Gemini sinh ra sẽ xuất hiện tại đây để bạn kiểm tra, chỉnh sửa hoặc xóa trước khi lưu thành bộ đề chính thức.
              </p>
            </div>
          ) : (
            <>
              {/* Quiz Metadata + Save CTA */}
              <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      2. Xem trước & Lưu thành bộ đề ({previewQuestions.length} câu)
                    </h2>
                    {generationMeta && (
                      <p className="mt-0.5 text-xs text-slate-500">
                        Trích xuất {generationMeta.extractedChars.toLocaleString('vi-VN')} ký tự • Model: {generationMeta.modelUsed}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={isSavingQuiz}
                    onClick={handleSaveAsQuiz}
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <Save className="h-4 w-4" />
                    {isSavingQuiz ? 'Đang lưu bộ đề...' : 'Lưu thành bộ đề'}
                  </button>
                </div>

                {saveError && (
                  <div className="mt-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{saveError}</span>
                  </div>
                )}

                <div className="mt-4 space-y-4">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Tên bộ đề <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={quizTitle}
                      onChange={(e) => setQuizTitle(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Mô tả bộ đề
                    </label>
                    <textarea
                      rows={2}
                      value={quizDescription}
                      onChange={(e) => setQuizDescription(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  <details className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5">
                    <summary className="cursor-pointer text-xs font-semibold text-slate-700">
                      Tùy chỉnh cài đặt mặc định của bộ đề (Xáo trộn / Chế độ hiện đáp án)
                    </summary>
                    <div className="mt-3">
                      <QuizSettingsFields
                        settings={quizSettings}
                        onChange={setQuizSettings}
                      />
                    </div>
                  </details>
                </div>
              </div>

              {/* Preview Questions List */}
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" />
                  Nhấn Sửa / Xóa từng câu trước khi lưu
                </span>
                <button
                  type="button"
                  onClick={handleOpenAddPreview}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Thêm câu thủ công
                </button>
              </div>

              <div className="space-y-4">
                {previewQuestions.map((question, index) => {
                  const typeMeta = getQuestionTypeMeta(question.type);
                  return (
                    <article
                      key={index}
                      className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex h-6 items-center rounded-lg bg-slate-900 px-2 text-xs font-bold text-white">
                            Câu {index + 1}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${typeMeta.badgeClass}`}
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
                            onClick={() => handleOpenEditPreview(index)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Sửa
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeletePreviewQuestion(index)}
                            className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                            title="Xóa câu hỏi này"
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
            </>
          )}
        </section>
      </div>

      {/* Edit / Add Preview Question Modal */}
      <QuestionFormModal
        isOpen={isModalOpen}
        initialQuestion={editingIndex !== null ? previewQuestions[editingIndex] : null}
        onSave={handleSaveModalQuestion}
        onClose={() => {
          setIsModalOpen(false);
          setEditingIndex(null);
        }}
      />
    </div>
  );
}
