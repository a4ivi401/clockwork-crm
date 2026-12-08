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

/**
 * "+ Подзадача" that becomes an inline input. Enter — add, Esc — cancel.
 *
 * Only one such field can be active at a time: focusing another one (or clicking anywhere else
 * on the page) blurs this input, which closes it. After Enter the input stays focused and empty,
 * so several items can be typed in a row.
 */
export function InlineAdd({ label, placeholder, onAdd, keepOpen = true, leading, className = '' }: Props) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const busy = useRef(false);
  const ref = useRef<HTMLInputElement>(null);

  const close = () => {
    setOpen(false);
    setValue('');
  };

  const submit = async () => {
    const title = value.trim();
    if (!title || busy.current) return;
    busy.current = true;
    // Clear immediately so the next item can be typed without waiting for the request.
    setValue('');
    ref.current?.focus();
    try {
      await onAdd(title);
    } catch {
      // Adding failed (the caller already showed the error): put the text back.
      setValue((v) => (v.trim() ? v : title));
      return;
    } finally {
      busy.current = false;
    }
    if (!keepOpen) close();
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
        placeholder={placeholder}
        onChange={(e) => setValue(e.target.value)}
        onBlur={close}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) void submit();
          if (e.key === 'Escape') close();
        }}
        maxLength={300}
        className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-ink-3"
      />
      <span onMouseDown={(e) => e.preventDefault()} className="hidden text-xs text-ink-3 sm:inline">
        {t('Enter — добавить · Esc — отмена')}
      </span>
    </div>
  );
}
