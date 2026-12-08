import { toast } from '@heroui/react';
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from '../../api/client';
import { useTimer, useTimerActions, useTimeEntryActions } from '../../api/hooks';
import type { TimeEntry } from '../../api/types';
import { toastError } from '../../lib/errors';
import { clock, humanDuration } from '../../lib/format';
import { useNow } from '../../lib/useNow';
import { t } from '../../i18n';

interface TimerContextValue {
  entry: TimeEntry | null;
  isRunning: (subtaskId: string) => boolean;
  start: (subtaskId: string) => Promise<void>;
  stop: () => Promise<void>;
  toggle: (subtaskId: string) => Promise<void>;
  setNote: (note: string) => Promise<void>;
  paletteOpen: boolean;
  setPaletteOpen: (open: boolean) => void;
}

const TimerContext = createContext<TimerContextValue | null>(null);

export function useTimerContext(): TimerContextValue {
  const ctx = use(TimerContext);
  if (!ctx) throw new Error('TimerProvider missing');
  return ctx;
}

export function TimerProvider({ children }: { children: ReactNode }) {
  const { data: entry = null } = useTimer();
  const actions = useTimerActions();
  const entries = useTimeEntryActions();
  const [paletteOpen, setPaletteOpen] = useState(false);

  const start = useCallback(
    async (subtaskId: string) => {
      const previous = entry;
      try {
        const started = await actions.start.mutateAsync({ subtaskId });
        if (previous && previous.subtaskId !== subtaskId) {
          const key = toast('Таймер переключён', {
            description: t('«{prev}» остановлен, запущен «{next}»', { prev: previous.subtaskTitle, next: started.subtaskTitle }),
            timeout: 6000,
            actionProps: {
              children: t('Отменить'),
              variant: 'tertiary',
              onPress: async () => {
                toast.close(key);
                try {
                  // Undo: drop the new entry and resume the previous one.
                  await api.delete(`/time-entries/${started.id}`);
                  await entries.update.mutateAsync({ id: previous.id, endedAt: null });
                } catch (e) {
                  toastError(e, t('Не удалось отменить'));
                }
              },
            },
          });
        }
      } catch (e) {
        toastError(e, t('Не удалось запустить таймер'));
      }
    },
    [entry, actions.start, entries.update],
  );

  const stop = useCallback(async () => {
    if (!entry) return;
    const seconds = secondsSince(entry.startedAt);
    try {
      await actions.stop.mutateAsync();
      toast.success(t('Записано {duration}', { duration: humanDuration(seconds) }), { description: entry.subtaskTitle });
    } catch (e) {
      toastError(e, t('Не удалось остановить таймер'));
    }
  }, [entry, actions.stop]);

  const value = useMemo<TimerContextValue>(
    () => ({
      entry,
      isRunning: (id) => entry?.subtaskId === id,
      start,
      stop,
      toggle: (id) => (entry?.subtaskId === id ? stop() : start(id)),
      setNote: async (note) => {
        if (entry) await entries.update.mutateAsync({ id: entry.id, note });
      },
      paletteOpen,
      setPaletteOpen,
    }),
    [entry, start, stop, entries.update, paletteOpen],
  );

  return (
    <TimerContext value={value}>
      <TimerDocumentTitle entry={entry} />
      {children}
    </TimerContext>
  );
}

const secondsSince = (iso: string) => (Date.now() - new Date(iso).getTime()) / 1000;

/**
 * Ticking elapsed seconds for a running entry. Ticks only in the component that renders it,
 * so the rest of the page doesn't re-render every second.
 */
export function useElapsed(startedAt: string | null | undefined): number {
  const now = useNow(!!startedAt);
  return startedAt ? Math.max(0, (now - new Date(startedAt).getTime()) / 1000) : 0;
}

/** Renders "1:12:45" for a running timer (isolated ticking leaf). */
export function ElapsedClock({ startedAt, base = 0, className }: { startedAt: string; base?: number; className?: string }) {
  const elapsed = useElapsed(startedAt);
  return <span className={className}>{clock(base + elapsed)}</span>;
}

/**
 * Moment the tracked-seconds snapshot currently on screen was received (`dataUpdatedAt` of the
 * query that produced it). Server totals include the running entry, so the live value must be
 * derived from when the total was measured — deriving it from render time resets the counter on
 * every re-render.
 */
const TrackedSnapshot = createContext<number | null>(null);

export function TrackedSnapshotProvider({ at, children }: { at: number; children: ReactNode }) {
  return <TrackedSnapshot value={at}>{children}</TrackedSnapshot>;
}

/**
 * Total tracked seconds (closed + running) advanced live from a server snapshot taken at `asOf`.
 *
 * The snapshot already counts the running entry up to `asOf`, so we only add the time elapsed
 * since then. That makes the value deterministic — it depends on the snapshot and the shared
 * clock, not on render time — so remounts, re-renders, refetches and hidden tabs converge on the
 * same number instead of resetting or double-counting.
 */
export function useTrackedSeconds(startedAt: string | null | undefined, trackedSeconds: number): number {
  const asOf = use(TrackedSnapshot);
  const now = useNow(!!startedAt);
  if (!startedAt) return trackedSeconds;
  // If the snapshot predates the timer start it does not contain the running entry yet.
  const since = Math.max(asOf ?? now, new Date(startedAt).getTime());
  return trackedSeconds + Math.max(0, now - since) / 1000;
}

/** Renders a tracked total that keeps advancing while `startedAt` belongs to it. */
export function TrackedClock({
  startedAt,
  trackedSeconds,
  className,
}: {
  startedAt: string;
  trackedSeconds: number;
  className?: string;
}) {
  return <span className={className}>{clock(useTrackedSeconds(startedAt, trackedSeconds))}</span>;
}

function TimerDocumentTitle({ entry }: { entry: TimeEntry | null }) {
  const elapsed = useElapsed(entry?.startedAt);
  useEffect(() => {
    document.title = entry ? `▶ ${clock(elapsed)} · ${entry.subtaskTitle}` : 'Clockwork';
  }, [entry, elapsed]);
  return null;
}
