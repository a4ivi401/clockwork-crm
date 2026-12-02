import { t } from '../i18n';
export function SkeletonRows({ rows = 3 }: { rows?: number }) {
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-card" aria-busy="true" aria-label={t('Загрузка')}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 border-b border-line px-5 py-4 last:border-0">
          <div className="h-8 w-1 animate-pulse rounded bg-wash" />
          <div className="flex flex-1 flex-col gap-1.5">
            <div className="h-2.5 animate-pulse rounded bg-wash" style={{ width: [180, 140, 200][i % 3] }} />
            <div className="h-2 animate-pulse rounded bg-[#F2F0EC]" style={{ width: [110, 90, 130][i % 3] }} />
          </div>
          <div className="h-1.5 w-28 animate-pulse rounded bg-wash" />
          <div className="h-2.5 w-12 animate-pulse rounded bg-wash" />
        </div>
      ))}
    </div>
  );
}
