import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock,
  ExternalLink,
  Filter,
  Play,
  Target,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../api/client';
import { formatDateTimeShortVi, getQuestionTypeMeta } from '../utils/shuffle';

function ScoreTooltip({ active, payload }) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0].payload;
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs shadow-lg">
      <p className="font-bold text-slate-900">{point.quiz_title}</p>
      <p className="mt-0.5 text-slate-500">{point.dateLabel}</p>
      <div className="mt-2 space-y-1 border-t border-slate-100 pt-2">
        <p className="text-slate-700">
          Điểm số:{' '}
          <strong className="text-indigo-600">
            {point.score} / {point.total_questions}
          </strong>
        </p>
        <p className="text-slate-700">
          Tỷ lệ đúng:{' '}
          <strong className="text-emerald-600">{point.accuracy_rate}%</strong>
        </p>
        <p className="text-slate-700">
          TB mỗi câu: <strong>{point.avg_time_seconds}s</strong>
        </p>
      </div>
    </div>
  );
}

export default function ReportsPage() {
  const [selectedQuizId, setSelectedQuizId] = useState('overview');
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const loadReport = async () => {
      setLoading(true);
      setError('');
      try {
        const data =
          selectedQuizId === 'overview'
            ? await api.getReportsOverview()
            : await api.getQuizReports(selectedQuizId);
        setReport(data);
      } catch (err) {
        setError(err.message || 'Không thể tải dữ liệu báo cáo.');
      } finally {
        setLoading(false);
      }
    };
    loadReport();
  }, [selectedQuizId]);

  const trendData = useMemo(() => {
    if (!report?.score_trend) return [];
    return report.score_trend.map((pt, idx) => ({
      ...pt,
      attemptLabel: `Lần ${idx + 1}`,
      dateLabel: formatDateTimeShortVi(pt.finished_at),
    }));
  }, [report]);

  const pieData = useMemo(() => {
    if (!report || report.total_answers === 0) return [];
    return [
      { name: 'Trả lời đúng', value: report.total_correct_answers, color: '#10b981' },
      { name: 'Trả lời sai', value: report.total_wrong_answers, color: '#f43f5e' },
    ];
  }, [report]);

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      {/* Header & Filter */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
            <BarChart3 className="h-3.5 w-3.5" />
            Phân tích kết quả học tập
          </span>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Báo cáo & Thống kê
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Theo dõi tiến độ điểm số theo thời gian và phát hiện những câu hỏi hay làm sai nhất.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Filter className="h-4 w-4 text-slate-400" />
          <select
            value={selectedQuizId}
            onChange={(e) => setSelectedQuizId(e.target.value)}
            className="min-w-60 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-800 shadow-xs focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
          >
            <option value="overview">Tất cả bộ đề (Tổng quan)</option>
            {(report?.quizzes || []).map((q) => (
              <option key={q.id} value={String(q.id)}>
                {q.title} ({q.attempt_count} lượt)
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="mt-6 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Loading */}
      {loading ? (
        <div className="mt-7 space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white"
              />
            ))}
          </div>
          <div className="h-80 animate-pulse rounded-2xl border border-slate-200 bg-white" />
        </div>
      ) : !report || report.total_attempts === 0 ? (
        <div className="mt-8 flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-20 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
            <BarChart3 className="h-7 w-7" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-slate-900">
            Chưa có dữ liệu làm bài nào
          </h2>
          <p className="mt-1.5 max-w-md text-sm text-slate-500">
            {selectedQuizId === 'overview'
              ? 'Hãy hoàn thành ít nhất một lượt làm bài để hệ thống tự động thống kê biểu đồ điểm và câu hỏi khó nhất.'
              : 'Bộ đề bạn chọn chưa có lượt làm bài nào. Hãy thử làm bài ngay!'}
          </p>
          <div className="mt-6 flex items-center gap-3">
            {selectedQuizId !== 'overview' && (
              <button
                type="button"
                onClick={() => setSelectedQuizId('overview')}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Xem tất cả bộ đề
              </button>
            )}
            <Link
              to={selectedQuizId === 'overview' ? '/' : `/play/${selectedQuizId}`}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700"
            >
              <Play className="h-4 w-4 fill-current" />
              Bắt đầu làm bài ngay
            </Link>
          </div>
        </div>
      ) : (
        <div className="mt-7 space-y-7">
          {/* KPI Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">
                  Tổng số lần làm bài
                </span>
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                  <Trophy className="h-4 w-4" />
                </div>
              </div>
              <p className="mt-2 text-2xl font-extrabold text-slate-900">
                {report.total_attempts}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                Điểm TB mỗi lượt: <strong>{report.average_score_rate}%</strong>
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">
                  Tỷ lệ đúng tổng thể
                </span>
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                  <Target className="h-4 w-4" />
                </div>
              </div>
              <p className="mt-2 text-2xl font-extrabold text-emerald-600">
                {report.overall_accuracy_rate}%
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                {report.total_correct_answers} đúng • {report.total_wrong_answers} sai
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">
                  Thời gian TB mỗi câu
                </span>
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                  <Clock className="h-4 w-4" />
                </div>
              </div>
              <p className="mt-2 text-2xl font-extrabold text-slate-900">
                {report.avg_time_per_question_seconds.toFixed(1)}s
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                Tính trên {report.total_answers} lượt trả lời
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">
                  Tổng câu đã trả lời
                </span>
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
                  <CheckCircle2 className="h-4 w-4" />
                </div>
              </div>
              <p className="mt-2 text-2xl font-extrabold text-slate-900">
                {report.total_answers}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                {report.scope === 'quiz' ? report.quiz_title : 'Toàn bộ thư viện bộ đề'}
              </p>
            </div>
          </div>

          {/* Charts Row */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Score Trend Chart */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs lg:col-span-8">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                    <TrendingUp className="h-4 w-4 text-indigo-600" />
                    Biểu đồ điểm số theo thời gian
                  </h2>
                  <p className="text-xs text-slate-500">
                    Tỷ lệ chính xác (%) qua từng lần hoàn thành bài làm.
                  </p>
                </div>
              </div>

              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={trendData}
                    margin={{ top: 10, right: 20, left: 0, bottom: 5 }}
                  >
                    <defs>
                      <linearGradient id="accuracyFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#4f46e5" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis
                      dataKey="dateLabel"
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      tickLine={false}
                    />
                    <YAxis
                      domain={[0, 100]}
                      unit="%"
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      tickLine={false}
                    />
                    <Tooltip content={<ScoreTooltip />} />
                    <Area
                      type="monotone"
                      dataKey="accuracy_rate"
                      name="Tỷ lệ đúng (%)"
                      stroke="#4f46e5"
                      strokeWidth={2.5}
                      fill="url(#accuracyFill)"
                      dot={{ r: 4, fill: '#4f46e5', strokeWidth: 2, stroke: '#ffffff' }}
                      activeDot={{ r: 6 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Correct vs Wrong Donut Chart */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs lg:col-span-4">
              <h2 className="text-base font-bold text-slate-900">
                Tỷ lệ Đúng / Sai tổng thể
              </h2>
              <p className="text-xs text-slate-500">
                Phân bổ kết quả trên tổng số {report.total_answers} câu trả lời.
              </p>

              <div className="mt-2 h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData}
                      cx="50%"
                      cy="45%"
                      innerRadius={58}
                      outerRadius={88}
                      paddingAngle={3}
                      dataKey="value"
                    >
                      {pieData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val, name) => [`${val} câu`, name]}
                      contentStyle={{
                        borderRadius: '12px',
                        borderColor: '#e2e8f0',
                        fontSize: '12px',
                      }}
                    />
                    <Legend
                      verticalAlign="bottom"
                      iconType="circle"
                      wrapperStyle={{ fontSize: '12px' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Hardest Questions Table */}
          <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-6 py-4">
              <div>
                <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                  <AlertTriangle className="h-4 w-4 text-rose-500" />
                  Top câu hỏi khó nhất
                </h2>
                <p className="text-xs text-slate-500">
                  Xếp hạng theo tỷ lệ trả lời sai cao nhất kèm thời gian trung bình mỗi câu.
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-bold tracking-wide text-slate-500 uppercase">
                    <th className="px-5 py-3">#</th>
                    <th className="px-5 py-3">Câu hỏi</th>
                    <th className="px-5 py-3">Dạng</th>
                    <th className="px-5 py-3 text-center">Lượt trả lời</th>
                    <th className="px-5 py-3">Tỷ lệ làm sai</th>
                    <th className="px-5 py-3 text-right">TG trung bình</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.hardest_questions.map((item, idx) => {
                    const typeMeta = getQuestionTypeMeta(item.type);
                    return (
                      <tr
                        key={item.question_id}
                        className="transition hover:bg-slate-50/80"
                      >
                        <td className="px-5 py-3.5 font-bold text-slate-400">
                          {idx + 1}
                        </td>
                        <td className="max-w-md px-5 py-3.5">
                          <p className="line-clamp-2 font-semibold text-slate-900">
                            {item.content}
                          </p>
                          <Link
                            to={`/editor/${item.quiz_id}`}
                            className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline"
                          >
                            {item.quiz_title}
                            <ExternalLink className="h-3 w-3" />
                          </Link>
                        </td>
                        <td className="px-5 py-3.5">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${typeMeta.badgeClass}`}
                          >
                            {typeMeta.shortLabel}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-center font-medium text-slate-700">
                          {item.total_attempts}
                          <span className="block text-[11px] text-slate-400">
                            ({item.wrong_count} sai / {item.correct_count} đúng)
                          </span>
                        </td>
                        <td className="w-44 px-5 py-3.5">
                          <div className="flex items-center gap-2.5">
                            <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                              <div
                                className={`h-full rounded-full ${
                                  item.wrong_rate >= 50
                                    ? 'bg-rose-500'
                                    : item.wrong_rate > 0
                                      ? 'bg-amber-500'
                                      : 'bg-emerald-500'
                                }`}
                                style={{ width: `${item.wrong_rate}%` }}
                              />
                            </div>
                            <span
                              className={`w-11 text-right text-xs font-bold ${
                                item.wrong_rate >= 50
                                  ? 'text-rose-600'
                                  : item.wrong_rate > 0
                                    ? 'text-amber-600'
                                    : 'text-emerald-600'
                              }`}
                            >
                              {item.wrong_rate}%
                            </span>
                          </div>
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono text-xs font-semibold text-slate-700">
                          {item.avg_time_seconds.toFixed(1)}s
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
