import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Eye, EyeOff, KeyRound, Loader2, X } from 'lucide-react';
import {
  api,
  clearSavedPasscode,
  getSavedPasscode,
  registerPasscodePromptHandler,
  setSavedPasscode,
} from '../api/client';

export default function PasscodeModal() {
  const [isOpen, setIsOpen] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [error, setError] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const resolverRef = useRef(null);

  useEffect(() => {
    const unregister = registerPasscodePromptHandler(({ message } = {}) => {
      return new Promise((resolve) => {
        resolverRef.current = resolve;
        setPasscode(getSavedPasscode());
        setShowPasscode(false);
        setError(message || '');
        setIsOpen(true);
      });
    });
    return unregister;
  }, []);

  const handleClose = () => {
    if (isVerifying) return;
    setIsOpen(false);
    if (resolverRef.current) {
      resolverRef.current(null);
      resolverRef.current = null;
    }
  };

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !isVerifying) {
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isVerifying]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = passcode.trim();
    if (!trimmed) {
      setError('Vui lòng nhập Mã PIN (Access Code).');
      return;
    }

    setError('');
    setIsVerifying(true);
    try {
      await api.verifyPasscode(trimmed);
      setSavedPasscode(trimmed);
      setIsOpen(false);
      if (resolverRef.current) {
        resolverRef.current(trimmed);
        resolverRef.current = null;
      }
    } catch {
      clearSavedPasscode();
      setError('Mã PIN không chính xác. Vui lòng kiểm tra lại.');
    } finally {
      setIsVerifying(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs"
      onClick={handleClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Nhập Mã PIN truy cập
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                Server đang bật bảo vệ ghi/xóa dữ liệu. Nhập Mã PIN 1 lần để lưu vào trình duyệt và tự động đính kèm cho các lần sau.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isVerifying}
            onClick={handleClose}
            className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
            aria-label="Đóng"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="app-passcode-input"
              className="mb-1.5 block text-xs font-semibold text-slate-700"
            >
              Mã PIN (X-App-Passcode)
            </label>
            <div className="relative">
              <input
                id="app-passcode-input"
                type={showPasscode ? 'text' : 'password'}
                autoFocus
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="Nhập mã PIN của bạn..."
                className="w-full rounded-xl border border-slate-300 py-2.5 pr-10 pl-3.5 text-sm font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPasscode((v) => !v)}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-600"
                title={showPasscode ? 'Ẩn mã PIN' : 'Hiện mã PIN'}
              >
                {showPasscode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              disabled={isVerifying}
              onClick={handleClose}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isVerifying}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-50"
            >
              {isVerifying ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Đang kiểm tra...
                </>
              ) : (
                'Xác nhận & Tiếp tục'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
