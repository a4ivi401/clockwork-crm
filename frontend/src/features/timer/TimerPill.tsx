import { Button, Popover } from '@heroui/react';
import { MessageSquare, Repeat, Square } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { clock, dayBounds, isoDate, money } from '../../lib/format';
import { ElapsedClock, useElapsed, useTimerContext } from './TimerProvider';
import { useMe, useTimeEntries } from '../../api/hooks';
import { intlLocale, t } from '../../i18n';

/** Running-timer pill in the top bar; click opens a popover with details, note and stop. */
export function TimerPill() {
  const { entry, stop, setNote, setPaletteOpen } = useTimerContext();
  const [open, setOpen] = useState(false);

  if (!entry) {
    return (
      <button
        type="button"
        onClick={() => setPaletteOpen(true)}
        className="hidden items-center gap-2 rounded-full border border-line px-3 py-1.5 text-[13px] text-ink-2 transition-colors hover:border-ink-3 hover:text-ink md:flex"
      >
        {t('Таймер не запущен')}
        <kbd className="num rounded border border-line px-1.5 text-[11px] text-ink-3">⌘K</kbd>
      </button>
    );
  }

  return (
    <div className="flex min-w-0 items-center gap-1 rounded-full bg-timer-soft py-1 pr-1 pl-1 md:py-1.5 md:pr-1.5 md:pl-1.5">
    <Popover isOpen={open} onOpenChange={setOpen}>
      <Popover.Trigger
        aria-label={t('Запущенный таймер')}
        className="flex min-w-0 cursor-pointer items-center gap-2 rounded-full py-1 pr-2 pl-2 sm:gap-3 md:py-0.5 text-left outline-offset-2 transition-colors hover:bg-[#F7DDD2]"
      >
        <span className="size-2 animate-pulse rounded-full bg-timer" />
        <span className="hidden max-w-56 min-w-0 flex-col leading-tight lg:flex">
          <span className="truncate text-[13px] font-semibold">{entry.subtaskTitle}</span>
          <span className="truncate text-[11px] text-ink-2">
            {entry.projectName} · {entry.taskTitle}
          </span>
        </span>
        <ElapsedClock startedAt={entry.startedAt} className="num text-sm font-medium" />
      </Popover.Trigger>
      <Popover.Content placement="bottom end" className="w-[min(340px,calc(100vw-16px))] overflow-hidden rounded-xl p-0">
        <Popover.Dialog className="p-0 outline-none">
          <TimerDetails
            onNote={setNote}
            onSwitch={() => {
              setOpen(false);
              setPaletteOpen(true);
            }}
            onStop={() => {
              setOpen(false);
              void stop();
            }}
          />
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
      <button
        type="button"
        aria-label={t('Остановить')}
        onClick={() => void stop()}
        className="flex size-8 shrink-0 items-center justify-center rounded-full bg-timer text-white transition-transform hover:scale-105 md:size-7"
      >
        <Square size={11} fill="currentColor" />
      </button>
    </div>
  );
}

function TimerDetails({ onNote, onSwitch, onStop }: { onNote: (n: string) => Promise<void>; onSwitch: () => void; onStop: () => void }) {
  const { entry } = useTimerContext();
  const [note, setNoteDraft] = useState(entry?.note ?? '');
  useEffect(() => setNoteDraft(entry?.note ?? ''), [entry?.id, entry?.note]);
  const { data: todays = [] } = useTimeEntries(dayBounds(isoDate(new Date())));
  const { data: me } = useMe();
  const elapsed = useElapsed(entry?.startedAt);
  if (!entry) return null;

  // Closed entries today + the live one.
  const closedToday = todays.filter((e) => e.endedAt).reduce((s, e) => s + e.seconds, 0);
  const totalToday = closedToday + elapsed;
  const started = new Date(entry.startedAt).toLocaleTimeString(intlLocale(), { hour: '2-digit', minute: '2-digit' });

  return (
    <div className="flex flex-col">
      <div className="flex flex-col gap-1.5 px-4 pt-4 pb-3">
        <span className="flex items-center gap-1.5 text-xs font-medium text-timer">
          <span className="size-1.5 rounded-full bg-timer" /> {t('Идёт запись · с {time}', { time: started })}
        </span>
        <span className="num text-[32px] leading-none font-medium tracking-tight">{clock(elapsed)}</span>
        <span className="mt-1 text-sm font-semibold">{entry.subtaskTitle}</span>
        <Link to={`/tasks/${entry.taskId}`} className="text-xs text-ink-3 hover:text-ink-2">
          {entry.projectName} → {entry.stageName} → {entry.taskTitle}
        </Link>
      </div>
      <div className="px-4 pb-3">
        <label className="flex h-9 items-center gap-2 rounded-lg bg-canvas px-2.5">
          <MessageSquare size={14} className="text-ink-3" />
          <input
            value={note}
            onChange={(e) => setNoteDraft(e.target.value)}
            onBlur={() => note !== entry.note && void onNote(note)}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            placeholder={t('Комментарий для отчёта…')}
            maxLength={1000}
            className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-ink-3"
          />
        </label>
      </div>
      <div className="flex justify-between border-t border-line bg-[#FAF9F7] px-4 py-2.5 text-xs text-ink-2">
        <span>{t('Сегодня всего')}</span>
        <span className="num">
          {clock(totalToday)}
          {me ? ` · ${money((totalToday / 3600) * me.hourlyRate)}` : ''}
        </span>
      </div>
      <div className="flex flex-wrap gap-2 border-t border-line p-3">
        <Button variant="secondary" className="min-w-36 flex-1" onPress={onSwitch}>
          <Repeat size={14} /> {t('Сменить подзадачу')}
        </Button>
        <Button variant="danger" className="min-w-36 flex-1" onPress={onStop}>
          <Square size={11} fill="currentColor" /> {t('Остановить')}
        </Button>
      </div>
    </div>
  );
}
