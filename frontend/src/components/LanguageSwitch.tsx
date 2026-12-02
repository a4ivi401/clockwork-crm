import { getLocale, LOCALES, t, type Locale } from '../i18n';

/** Segmented UA / RU / EN control. `compact` shows short codes (login page). */
export function LanguageSwitch({ onChange, compact = false }: { onChange: (l: Locale) => void; compact?: boolean }) {
  const current = getLocale();
  return (
    <div
      role="radiogroup"
      aria-label={t('Язык интерфейса')}
      className={`inline-grid grid-cols-3 rounded-lg bg-wash p-0.5 ${compact ? 'text-xs' : 'w-full max-w-sm text-[13px]'}`}
    >
      {LOCALES.map((l) => (
        <button
          key={l.id}
          type="button"
          role="radio"
          lang={l.id}
          aria-checked={current === l.id}
          onClick={() => current !== l.id && onChange(l.id)}
          className={`rounded-md ${compact ? 'px-2.5 py-1' : 'py-1.5'} ${
            current === l.id ? 'bg-card font-medium text-ink shadow-[0_1px_2px_rgba(0,0,0,0.06)]' : 'text-ink-2 hover:text-ink'
          }`}
        >
          {compact ? l.short : l.label}
        </button>
      ))}
    </div>
  );
}
