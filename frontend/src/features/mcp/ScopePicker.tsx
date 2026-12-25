import type { McpScope } from '../../api/types';
import { CheckBox } from '../../components/CheckBox';
import { SCOPE_LIST, toggleScope } from './scopes';

export function ScopePicker({ value, onChange }: { value: McpScope[]; onChange: (scopes: McpScope[]) => void }) {
  return (
    <div className="divide-y divide-line overflow-hidden rounded-lg border border-line">
      {SCOPE_LIST.map((scope) => {
        const checked = value.includes(scope.id);
        const set = (on: boolean) => onChange(toggleScope(value, scope.id, on));
        return (
          <div
            key={scope.id}
            onClick={() => set(!checked)}
            className="flex cursor-pointer items-start gap-3 px-3.5 py-2.5 transition-colors hover:bg-[#FBFAF8]"
          >
            <div className="pt-0.5">
              <CheckBox checked={checked} onChange={set} label={scope.label} size={17} />
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`text-[13px] font-medium ${scope.danger ? 'text-timer' : 'text-ink'}`}>{scope.label}</span>
                <span className="num rounded bg-wash px-1.5 py-0.5 text-[11px] text-ink-2">{scope.id}</span>
              </div>
              <span className="text-xs leading-snug text-ink-3">{scope.description}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
