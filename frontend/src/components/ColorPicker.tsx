import { Check } from 'lucide-react';
import { t } from '../i18n';

export const PROJECT_COLORS = ['#D9531E', '#3A6EA5', '#2E7D4F', '#8A6BB8', '#C28A1E', '#3F8F8C', '#6B6F7A'];

export function ColorPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div className="flex items-center gap-2.5" role="radiogroup" aria-label={t('Цвет')}>
      {PROJECT_COLORS.map((c) => {
        const selected = c.toLowerCase() === value.toLowerCase();
        return (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={c}
            onClick={() => onChange(c)}
            className={`flex size-7 items-center justify-center rounded-full border-2 transition-colors ${selected ? 'border-ink' : 'border-transparent hover:border-line'}`}
          >
            <span className="flex size-5 items-center justify-center rounded-full" style={{ background: c }}>
              {selected && <Check size={12} color="#fff" strokeWidth={3} />}
            </span>
          </button>
        );
      })}
    </div>
  );
}
