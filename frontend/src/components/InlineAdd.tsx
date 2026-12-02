import { Plus } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { t } from '../i18n';

interface Props {
  label: string;
  placeholder: string;
  onAdd: (title: string) => Promise<unknown> | void;
  /** Keep the input open after adding (for entering several items in a row). */
  keepOpen?: boolean;
  leading?: ReactNode;
  className?: string;
}

/** "+ Подзадача" that becomes an inline input. Enter — add, Esc — cancel. */
export function InlineAdd({ label, placeholder, onAdd, keepOpen = true, leading, className = '' }: Props) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLInputElement>(null);

  const submit = async () => {
    const title = value.trim();
    if (!title || busy) return;
    setBusy(true);
    try {
      await onAdd(title);
      setValue('');
      if (keepOpen) ref.current?.focus();
      else setOpen(false);
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`flex items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] text-ink-3 transition-colors hover:text-ink ${className}`}
      >
        <Plus size={14} /> {label}
      </button>
    );
  }

  return (
    <div className={`flex items-center gap-2.5 rounded-lg border-[1.5px] border-ink bg-card px-2.5 py-1.5 ${className}`}>
      {leading}
      <input
        ref={ref}
        autoFocus
        value={value}
        disabled={busy}
        placeholder={placeholder}
        onChange={(e) => setValue(e.target.value)}
        onBlur={() => !value.trim() && setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void submit();
          if (e.key === 'Escape') {
            setValue('');
            setOpen(false);
          }
        }}
        maxLength={300}
        className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-ink-3"
      />
      <span className="hidden text-xs text-ink-3 sm:inline">{t('Enter — добавить · Esc — отмена')}</span>
    </div>
  );
}
