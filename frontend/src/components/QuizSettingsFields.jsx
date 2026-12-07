import { Shuffle, Eye, CheckCircle2 } from 'lucide-react';

export default function QuizSettingsFields({ settings, onChange }) {
  const updateField = (key, value) => {
    onChange({
      ...settings,
      [key]: value,
    });
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2.5">
        <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 transition hover:border-slate-300">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-indigo-600 shadow-xs ring-1 ring-slate-200">
              <Shuffle className="h-4 w-4" />
            </div>
            <div>
              <span className="block text-sm font-medium text-slate-800">
                Xáo trộn thứ tự câu hỏi
              </span>
              <span className="block text-xs text-slate-500">
                Đảo ngẫu nhiên vị trí các câu hỏi mỗi lần làm bài
              </span>
            </div>
          </div>
          <input
            type="checkbox"
            checked={Boolean(settings.shuffle_questions)}
            onChange={(e) => updateField('shuffle_questions', e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-indigo-600 accent-indigo-600"
          />
        </label>

        <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 transition hover:border-slate-300">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-violet-600 shadow-xs ring-1 ring-slate-200">
              <Shuffle className="h-4 w-4" />
            </div>
            <div>
              <span className="block text-sm font-medium text-slate-800">
                Xáo trộn thứ tự đáp án
              </span>
              <span className="block text-xs text-slate-500">
                Đảo vị trí A, B, C, D và tự động đối chiếu đúng đáp án
              </span>
            </div>
          </div>
          <input
            type="checkbox"
            checked={Boolean(settings.shuffle_options)}
            onChange={(e) => updateField('shuffle_options', e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-indigo-600 accent-indigo-600"
          />
        </label>
      </div>

      <div>
        <div className="mb-2 flex items-center gap-1.5 text-sm font-medium text-slate-800">
          <Eye className="h-4 w-4 text-slate-500" />
          <span>Chế độ hiển thị đáp án</span>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => updateField('show_answer_mode', 'instant')}
            className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition ${
              settings.show_answer_mode === 'instant'
                ? 'border-indigo-500 bg-indigo-50/70 ring-1 ring-indigo-500'
                : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
            }`}
          >
            <div className="flex w-full items-center justify-between">
              <span className="text-sm font-semibold text-slate-900">
                Hiện ngay sau mỗi câu
              </span>
              {settings.show_answer_mode === 'instant' && (
                <CheckCircle2 className="h-4 w-4 text-indigo-600" />
              )}
            </div>
            <span className="mt-1 text-xs leading-relaxed text-slate-500">
              Xem đúng/sai và giải thích ngay sau khi xác nhận từng câu.
            </span>
          </button>

          <button
            type="button"
            onClick={() => updateField('show_answer_mode', 'end')}
            className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition ${
              settings.show_answer_mode === 'end'
                ? 'border-indigo-500 bg-indigo-50/70 ring-1 ring-indigo-500'
                : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
            }`}
          >
            <div className="flex w-full items-center justify-between">
              <span className="text-sm font-semibold text-slate-900">
                Chỉ hiện cuối bài
              </span>
              {settings.show_answer_mode === 'end' && (
                <CheckCircle2 className="h-4 w-4 text-indigo-600" />
              )}
            </div>
            <span className="mt-1 text-xs leading-relaxed text-slate-500">
              Làm liền mạch như thi thật, xem chi tiết kết quả khi nộp bài.
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
