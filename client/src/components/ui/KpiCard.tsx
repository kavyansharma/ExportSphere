import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

type Accent = 'blue' | 'indigo' | 'emerald' | 'sky' | 'amber' | 'violet';

const ACCENT_BG: Record<Accent, string> = {
  blue: 'bg-blue-50 text-blue-600 ring-1 ring-blue-100',
  indigo: 'bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100',
  emerald: 'bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100',
  sky: 'bg-sky-50 text-sky-600 ring-1 ring-sky-100',
  amber: 'bg-amber-50 text-amber-600 ring-1 ring-amber-100',
  violet: 'bg-violet-50 text-violet-600 ring-1 ring-violet-100',
};

export function KpiCard({
  label,
  value,
  subtext,
  icon,
  accent = 'indigo',
  onClick,
  title,
}: {
  label: string;
  value: string | number;
  subtext?: string;
  icon: ReactNode;
  accent?: Accent;
  onClick?: () => void;
  title?: string;
}) {
  return (
    <div
      onClick={onClick}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      title={title}
      className={cn(
        'group flex h-full min-w-0 flex-col justify-between rounded-xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition duration-150 sm:p-4.5',
        onClick &&
          'cursor-pointer hover:-translate-y-0.5 hover:border-indigo-300/80 hover:shadow-md hover:shadow-slate-200/60 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-1 focus-visible:outline-none'
      )}
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold leading-snug tracking-wide text-slate-500 uppercase break-words">
            {label}
          </p>
        </div>
        <div
          className={cn(
            'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-transform duration-150',
            onClick && 'group-hover:scale-105',
            ACCENT_BG[accent]
          )}
        >
          {icon}
        </div>
      </div>
      <div className="mt-2.5">
        <p className="text-2xl font-bold leading-none tracking-tight text-slate-900 tabular-nums sm:text-[26px]">
          {value}
        </p>
        {subtext && (
          <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-500">{subtext}</p>
        )}
      </div>
    </div>
  );
}
