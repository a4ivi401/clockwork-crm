import type { ReactNode } from 'react';

interface Props {
  icon: ReactNode;
  title: string;
  description: string;
  actions?: ReactNode;
  className?: string;
}

export function EmptyState({ icon, title, description, actions, className = '' }: Props) {
  return (
    <div className={`mx-auto flex max-w-md flex-col items-center gap-4 text-center ${className}`}>
      <div className="flex size-12 items-center justify-center rounded-xl border border-line bg-card text-ink-2">{icon}</div>
      <div className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        <p className="text-sm leading-relaxed text-ink-2">{description}</p>
      </div>
      {actions && <div className="flex gap-2">{actions}</div>}
    </div>
  );
}
