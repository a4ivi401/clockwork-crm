import { Check } from 'lucide-react';

/** Compact square checkbox used in task/subtask rows. */
export function CheckBox({ checked, onChange, label, size = 18 }: { checked: boolean; onChange: (v: boolean) => void; label: string; size?: number }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
      className={`relative flex shrink-0 items-center justify-center rounded-[5px] border-[1.5px] transition-colors after:absolute after:-inset-2.5 after:content-[''] ${
        checked ? 'border-ok bg-ok text-white' : 'border-[#C9C6BE] bg-card hover:border-ink-2'
      }`}
      style={{ width: size, height: size }}
    >
      {checked && <Check size={size - 6} strokeWidth={3} />}
    </button>
  );
}
