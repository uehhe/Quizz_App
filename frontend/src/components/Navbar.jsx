import { Link, useLocation } from 'react-router-dom';
import { BarChart3, BookOpenCheck, Home, Sparkles } from 'lucide-react';

const NAV_ITEMS = [
  { to: '/', label: 'Bộ đề', icon: Home, match: (path) => path === '/' },
  {
    to: '/ai-generator',
    label: 'AI Tạo đề',
    icon: Sparkles,
    match: (path) => path.startsWith('/ai-generator'),
  },
  {
    to: '/reports',
    label: 'Báo cáo',
    icon: BarChart3,
    match: (path) => path.startsWith('/reports'),
  },
];

export default function Navbar() {
  const location = useLocation();

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-6">
        <Link
          to="/"
          className="flex items-center gap-2.5 text-slate-900 transition-opacity hover:opacity-85"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-200">
            <BookOpenCheck className="h-5 w-5" />
          </div>
          <div className="leading-tight">
            <span className="block text-base font-bold tracking-tight">Quiz Studio</span>
            <span className="hidden text-[11px] font-medium text-slate-500 sm:block">
              Luyện tập trắc nghiệm cá nhân
            </span>
          </div>
        </Link>

        <nav className="flex items-center gap-1.5">
          {NAV_ITEMS.map(({ to, label, icon: Icon, match }) => {
            const active = match(location.pathname);
            return (
              <Link
                key={to}
                to={to}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${
                  active
                    ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200/80'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="hidden items-center gap-2 md:flex">
          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
            {import.meta.env.VITE_API_URL ? 'Cloud' : 'Local'}
          </span>
        </div>
      </div>
    </header>
  );
}
