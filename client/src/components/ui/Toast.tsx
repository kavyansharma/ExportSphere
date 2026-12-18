import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export interface ToastItem {
  id: number;
  type: 'success' | 'error' | 'info' | 'warning';
  message: string;
}

export function ToastContainer({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: number) => void;
}) {
  if (toasts.length === 0) return null;

  return (
    <div className="fixed right-4 bottom-4 z-[60] flex max-w-md flex-col gap-2">
      {toasts.map((t) => {
        const styles = {
          success: 'border-emerald-200 bg-white text-slate-800',
          error: 'border-rose-200 bg-white text-slate-800',
          warning: 'border-amber-200 bg-amber-50 text-amber-950',
          info: 'border-indigo-200 bg-white text-slate-800',
        }[t.type];

        const icon = {
          success: <CheckCircle2 className="h-4.5 w-4.5 shrink-0 text-emerald-600" />,
          error: <AlertCircle className="h-4.5 w-4.5 shrink-0 text-rose-600" />,
          warning: <AlertCircle className="h-4.5 w-4.5 shrink-0 text-amber-600" />,
          info: <Info className="h-4.5 w-4.5 shrink-0 text-indigo-600" />,
        }[t.type];

        return (
          <div
            key={t.id}
            className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm shadow-lg ${styles}`}
          >
            <div className="mt-0.5">{icon}</div>
            <p className="flex-1 leading-snug">{t.message}</p>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              className="rounded p-0.5 text-slate-400 hover:text-slate-700"
              aria-label="Dismiss notification"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
