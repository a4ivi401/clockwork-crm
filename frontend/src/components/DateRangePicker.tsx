import { Button, Popover } from '@heroui/react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTimeEntries } from '../api/hooks';
import { dayBounds, dmy, isoDate } from '../lib/format';
import { intlLocale, t } from '../i18n';

export interface DateRange {
  from: string; // YYYY-MM-DD
  to: string;
}

export interface Preset {
  id: string;
  label: string;
  range: DateRange | null; // null = unavailable
}

const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const parse = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
};

export function standardPresets(): Preset[] {
  const now = new Date();
  const today = isoDate(now);
  const dow = (now.getDay() + 6) % 7; // Monday = 0
  const weekStart = addDays(now, -dow);
  return [
    { id: 'this-month', label: t('Этот месяц'), range: { from: isoDate(new Date(now.getFullYear(), now.getMonth(), 1)), to: today } },
    {
      id: 'last-month',
      label: t('Прошлый месяц'),
      range: { from: isoDate(new Date(now.getFullYear(), now.getMonth() - 1, 1)), to: isoDate(new Date(now.getFullYear(), now.getMonth(), 0)) },
    },
    { id: 'this-week', label: t('Эта неделя'), range: { from: isoDate(weekStart), to: today } },
    { id: 'last-week', label: t('Прошлая неделя'), range: { from: isoDate(addDays(weekStart, -7)), to: isoDate(addDays(weekStart, -1)) } },
    { id: '30d', label: t('Последние 30 дней'), range: { from: isoDate(addDays(now, -29)), to: today } },
  ];
}

export function formatRange(r: DateRange): string {
  return r.from === r.to ? dmy(r.from) : `${dmy(r.from)} — ${dmy(r.to)}`;
}

const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
/** Month names / Monday-first weekday names in the UI language. */
const monthName = (i: number) => cap(new Intl.DateTimeFormat(intlLocale(), { month: 'long' }).format(new Date(2026, i, 1)));
const weekdayNames = () =>
  Array.from({ length: 7 }, (_, i) =>
    cap(new Intl.DateTimeFormat(intlLocale(), { weekday: 'short' }).format(new Date(2026, 0, 5 + i))).replace('.', ''),
  );

interface Props {
  value: DateRange;
  onChange: (r: DateRange) => void;
  presets?: Preset[];
  /** Days with tracked time get a dot; filter them by project. */
  projectId?: string;
}

/** Frame 16: presets on the left, month calendar with dots on days that have time. */
export function DateRangePicker({ value, onChange, presets = standardPresets(), projectId }: Props) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => parse(value.to));
  const [draft, setDraft] = useState<{ from: string; to: string | null }>({ from: value.from, to: value.to });
  const [hover, setHover] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setDraft({ from: value.from, to: value.to });
      setMonth(parse(value.to));
    }
  }, [open, value.from, value.to]);

  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const last = new Date(month.getFullYear(), month.getMonth() + 1, 0);
  const { data: entries = [] } = useTimeEntries({ ...dayBounds(isoDate(first), isoDate(last)), projectId }, open);
  const daysWithTime = useMemo(() => new Set(entries.map((e) => isoDate(new Date(e.startedAt)))), [entries]);

  const cells = useMemo(() => {
    const offset = (first.getDay() + 6) % 7;
    return Array.from({ length: Math.ceil((offset + last.getDate()) / 7) * 7 }, (_, i) => {
      const d = addDays(first, i - offset);
      return { iso: isoDate(d), day: d.getDate(), inMonth: d.getMonth() === month.getMonth() };
    });
  }, [month]); // eslint-disable-line react-hooks/exhaustive-deps

  const today = isoDate(new Date());
  const end = draft.to ?? hover ?? draft.from;
  const [lo, hi] = draft.from <= end ? [draft.from, end] : [end, draft.from];

  const pick = (iso: string) => {
    if (draft.to === null) {
      const r = iso < draft.from ? { from: iso, to: draft.from } : { from: draft.from, to: iso };
      setDraft(r);
      onChange(r);
      setOpen(false);
    } else {
      setDraft({ from: iso, to: null });
    }
  };

  const activePreset = presets.find((p) => p.range && p.range.from === value.from && p.range.to === value.to);

  return (
    <Popover isOpen={open} onOpenChange={setOpen}>
      <Button variant="secondary" className="max-w-full min-w-0 justify-start gap-2 font-normal">
        <CalendarDays size={15} className="text-ink-3" />
        <span className="num text-[13px]">{formatRange(value)}</span>
        {activePreset && <span className="truncate text-xs text-ink-3 max-sm:hidden">· {activePreset.label}</span>}
      </Button>
      <Popover.Content placement="bottom start" className="max-w-[calc(100vw-16px)] overflow-hidden rounded-xl p-0">
        <Popover.Dialog className="flex p-0 outline-none max-sm:max-h-[calc(100dvh-140px)] max-sm:flex-col max-sm:overflow-y-auto">
          <div className="flex w-48 flex-col gap-0.5 border-r border-line bg-[#FAF9F7] p-2 max-sm:w-full max-sm:flex-row max-sm:flex-wrap max-sm:gap-1 max-sm:border-r-0 max-sm:border-b">
            {presets.map((p) => (
              <button
                key={p.id}
                type="button"
                disabled={!p.range}
                onClick={() => {
                  if (!p.range) return;
                  onChange(p.range);
                  setOpen(false);
                }}
                className={`rounded-lg px-2.5 py-2 text-left text-[13px] max-sm:py-1.5 disabled:cursor-not-allowed disabled:opacity-40 ${
                  activePreset?.id === p.id ? 'bg-card font-medium shadow-[0_0_0_1px_#E4E1DA]' : 'text-ink-2 hover:bg-wash hover:text-ink'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <div className="flex w-[300px] max-w-full flex-col gap-3 p-4 max-sm:w-full max-sm:p-3">
            <div className="flex items-center justify-between">
              <button type="button" aria-label={t('Предыдущий месяц')} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} className="rounded-md p-1 text-ink-2 hover:bg-wash pointer-coarse:p-2">
                <ChevronLeft size={16} />
              </button>
              <span className="text-sm font-medium">
                {monthName(month.getMonth())} {month.getFullYear()}
              </span>
              <button type="button" aria-label={t('Следующий месяц')} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} className="rounded-md p-1 text-ink-2 hover:bg-wash pointer-coarse:p-2">
                <ChevronRight size={16} />
              </button>
            </div>
            <div className="grid grid-cols-7 gap-y-1 text-center">
              {weekdayNames().map((w) => (
                <span key={w} className="pb-1 text-[11px] text-ink-3">{w}</span>
              ))}
              {cells.map((c) => {
                const inRange = c.iso >= lo && c.iso <= hi;
                const edge = c.iso === lo || c.iso === hi;
                return (
                  <button
                    key={c.iso}
                    type="button"
                    onClick={() => pick(c.iso)}
                    onMouseEnter={() => setHover(c.iso)}
                    className={`relative flex h-9 flex-col pointer-coarse:h-10 items-center justify-center text-[13px] ${
                      edge ? 'rounded-lg bg-ink font-medium text-white' : inRange ? 'bg-wash' : 'rounded-lg hover:bg-wash'
                    } ${c.inMonth ? '' : 'text-ink-3/60'} ${c.iso === today && !edge ? 'font-semibold' : ''}`}
                  >
                    <span className="num">{c.day}</span>
                    {daysWithTime.has(c.iso) && (
                      <span className={`absolute bottom-1 size-1 rounded-full ${edge ? 'bg-white' : 'bg-ink-3'}`} />
                    )}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center justify-between border-t border-line pt-3 text-xs text-ink-3">
              <span className="flex items-center gap-1.5">
                <span className="size-1 rounded-full bg-ink-3" /> {t('есть записи')}
              </span>
              <span>{draft.to === null ? t('Выберите конец периода') : t('Выберите начало')}</span>
            </div>
          </div>
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  );
}
