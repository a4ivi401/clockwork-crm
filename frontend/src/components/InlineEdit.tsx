import { useEffect, useRef, useState } from 'react';
import { t } from '../i18n';

interface Props {
  value: string;
  onSave: (value: string) => void;
  className?: string;
  /** Externally request edit mode (e.g. from a context menu). */
  editing?: boolean;
  onEditingChange?: (editing: boolean) => void;
}

/** Text that turns into an input on double-click or F2; Enter/blur saves, Esc cancels. */
export function InlineEdit({ value, onSave, className = '', editing: editingProp, onEditingChange }: Props) {
  const [editingState, setEditingState] = useState(false);
  const editing = editingProp ?? editingState;
  const setEditing = (v: boolean) => {
    setEditingState(v);
    onEditingChange?.(v);
  };
  const [draft, setDraft] = useState(value);
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) {
      setDraft(value);
      requestAnimationFrame(() => ref.current?.select());
    }
  }, [editing, value]);

  const commit = () => {
    const next = draft.trim();
    setEditing(false);
    if (next && next !== value) onSave(next);
  };

  if (!editing) {
    return (
      <span
        className={`cursor-text ${className}`}
        onDoubleClick={(e) => {
          e.stopPropagation();
          setEditing(true);
        }}
        onKeyDown={(e) => e.key === 'F2' && setEditing(true)}
        tabIndex={0}
        title={t('Двойной клик — переименовать')}
      >
        {value}
      </span>
    );
  }

  return (
    <input
      ref={ref}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onBlur={commit}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') commit();
        if (e.key === 'Escape') setEditing(false);
      }}
      maxLength={300}
      className={`w-full min-w-0 rounded-md border border-ink bg-card px-1.5 py-0.5 outline-none ${className}`}
    />
  );
}
