import { Info } from 'lucide-react';

export function SampleDataBanner({ message }: { message?: string }) {
  return (
    <div className="flex items-start gap-2.5 rounded-xl border border-amber-200/90 bg-amber-50/75 px-4 py-2.5 text-xs text-amber-900">
      <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
      <p className="leading-relaxed">
        {message || (
          <>
            Records badged <strong className="font-semibold">Sample</strong> are synthetic demo
            buyers using reserved <code className="rounded bg-amber-100 px-1 py-0.5">.example</code>{' '}
            domains and fictional <code className="rounded bg-amber-100 px-1 py-0.5">555-01xx</code>{' '}
            phone numbers. Real leads you add are badged{' '}
            <strong className="font-semibold">Real</strong>.
          </>
        )}
      </p>
    </div>
  );
}
