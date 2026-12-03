interface Props {
  value: number; // 0..100
  width?: number | string;
  height?: number;
}

export function ProgressBar({ value, width = 180, height = 6 }: Props) {
  const done = value >= 100;
  return (
    <div
      role="progressbar"
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={100}
      className="shrink-0 overflow-hidden rounded-full bg-wash"
      style={{ width, maxWidth: '100%', height }}
    >
      <div
        className={`h-full rounded-full transition-[width] duration-300 ${done ? 'bg-ok' : 'bg-ink'}`}
        style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
      />
    </div>
  );
}
