import { Button, Dropdown, Label, Separator } from '@heroui/react';
import { Clock, MoreHorizontal, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useMe, useProjects, useTimeEntries, useTimeEntryActions } from '../../api/hooks';
import type { TimeEntry } from '../../api/types';
import { DateRangePicker, standardPresets, type DateRange } from '../../components/DateRangePicker';
import { EmptyState } from '../../components/EmptyState';
import { SkeletonRows } from '../../components/Skeleton';
import { toastError } from '../../lib/errors';
import { clock, dayBounds, hours, isoDate, money, relativeDay, time } from '../../lib/format';
import { deleteWithUndo, useHiddenIds } from '../../lib/undoableDelete';
import { PageHeader } from '../layout/AppShell';
import { ElapsedClock } from '../timer/TimerProvider';
import { ManualEntryModal } from './ManualEntryModal';
import { intlLocale, t } from '../../i18n';

/** Frame 08: time log grouped by day, filter by project and period. */
export function TimePage() {
  const [params, setParams] = useSearchParams();
  const projectId = params.get('projectId') ?? '';
  const range: DateRange = {
    from: params.get('from') ?? standardPresets()[0]!.range!.from,
    to: params.get('to') ?? isoDate(new Date()),
  };
  const setParam = (patch: Record<string, string>) =>
    setParams((p) => {
      const n = new URLSearchParams(p);
      for (const [k, v] of Object.entries(patch)) {
        if (v) n.set(k, v);
        else n.delete(k);
      }
      return n;
    }, { replace: true });

  const { data: projects = [] } = useProjects();
  const { data: me } = useMe();
  const { data: entries, isPending } = useTimeEntries({ ...dayBounds(range.from, range.to), projectId: projectId || undefined });
  const actions = useTimeEntryActions();
  const hidden = useHiddenIds();
  const [modal, setModal] = useState<{ entry?: TimeEntry } | null>(null);

  const rateByProject = useMemo(() => new Map(projects.map((p) => [p.id, p.hourlyRate ?? me?.hourlyRate ?? 0])), [projects, me]);

  const days = useMemo(() => {
    const groups = new Map<string, TimeEntry[]>();
    for (const e of (entries ?? []).filter((x) => !hidden.has(x.id))) {
      const d = isoDate(new Date(e.startedAt));
      groups.set(d, [...(groups.get(d) ?? []), e]);
    }
    return [...groups.entries()].sort(([a], [b]) => b.localeCompare(a));
  }, [entries, hidden]);

  const visible = days.flatMap(([, es]) => es);
  const total = visible.reduce((s, e) => s + e.seconds, 0);
  const totalUsd = visible.reduce((s, e) => s + (e.seconds / 3600) * (rateByProject.get(e.projectId) ?? 0), 0);

  const remove = (e: TimeEntry) =>
    deleteWithUndo({
      id: e.id,
      title: t('Запись удалена'),
      description: `${e.subtaskTitle} · ${clock(e.seconds)}`,
      perform: () => actions.remove.mutateAsync(e.id),
      onError: (err) => toastError(err, t('Не удалось удалить запись')),
    });

  return (
    <>
      <PageHeader
        title={t('Время')}
        subtitle={
          <span>
            {t('За период')} <span className="num">{hours(total)}</span> · <span className="num">{money(totalUsd)}</span>
          </span>
        }
        actions={<Button onPress={() => setModal({})}><Plus size={15} /> {t('Добавить вручную')}</Button>}
      />
      <div className="mb-5 flex flex-wrap items-center gap-2 sm:gap-3">
        <DateRangePicker value={range} onChange={(r) => setParam({ from: r.from, to: r.to })} projectId={projectId || undefined} />
        <select
          value={projectId}
          onChange={(e) => setParam({ projectId: e.target.value })}
          className="h-10 max-w-full min-w-0 rounded-[var(--radius)] border border-line bg-card px-3 text-[13px] outline-none focus:border-ink max-sm:w-full"
        >
          <option value="">{t('Все проекты')}</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </div>

      {isPending ? (
        <SkeletonRows rows={5} />
      ) : days.length === 0 ? (
        <EmptyState
          className="pt-16"
          icon={<Clock size={20} />}
          title={t('За этот период записей нет')}
          description={t('Запустите таймер на подзадаче (⌘K) или добавьте время вручную.')}
          actions={<Button variant="secondary" onPress={() => setModal({})}>{t('Добавить вручную')}</Button>}
        />
      ) : (
        <div className="flex flex-col gap-6">
          {days.map(([day, list]) => {
            const sum = list.reduce((s, e) => s + e.seconds, 0);
            return (
              <section key={day} className="flex flex-col gap-2">
                <div className="flex items-baseline justify-between px-1">
                  <h2 className="text-sm font-semibold">
                    {relativeDay(list[0]!.startedAt)}
                    <span className="ml-2 font-normal text-ink-3">
                      {new Date(list[0]!.startedAt).toLocaleDateString(intlLocale(), { weekday: 'long' })}
                    </span>
                  </h2>
                  <span className="num text-[13px] text-ink-2">{clock(sum)}</span>
                </div>
                <div className="overflow-hidden rounded-xl border border-line bg-card">
                  {list.map((e) => (
                    <div
                      key={e.id}
                      onDoubleClick={() => e.endedAt && setModal({ entry: e })}
                      className="group grid grid-cols-[110px_minmax(0,1fr)_minmax(0,1fr)_90px_36px] items-center gap-4 border-b border-line px-5 py-3 last:border-0 hover:bg-[#FBFAF8] max-md:grid-cols-[minmax(0,1fr)_auto_36px] max-md:gap-x-2 max-md:gap-y-0.5 max-md:py-2.5 max-md:pr-2 max-md:pl-4"
                    >
                      <span className="num text-[13px] text-ink-2 max-md:col-start-1 max-md:row-start-2 max-md:text-xs max-md:text-ink-3">
                        {time(e.startedAt)}–{e.endedAt ? time(e.endedAt) : '…'}
                      </span>
                      <span className="flex min-w-0 flex-col max-md:col-start-1 max-md:row-start-1">
                        <span className="truncate text-sm">{e.subtaskTitle}</span>
                        {e.note && <span className="truncate text-xs text-ink-3">{e.note}</span>}
                      </span>
                      <Link to={`/tasks/${e.taskId}`} className="flex min-w-0 items-center gap-2 text-[13px] text-ink-2 hover:text-ink max-md:col-start-1 max-md:row-start-3 max-md:text-xs">
                        <span className="size-2 shrink-0 rounded-full" style={{ background: e.projectColor }} />
                        <span className="truncate">
                          {e.projectName} · {e.taskTitle}
                        </span>
                      </Link>
                      <span className={`num text-right text-sm max-md:col-start-2 max-md:row-[1/4] ${e.endedAt ? '' : 'font-medium text-timer'}`}>
                        {e.endedAt ? clock(e.seconds) : <ElapsedClock startedAt={e.startedAt} />}
                      </span>
                      <Dropdown>
                        <Button isIconOnly variant="ghost" size="sm" aria-label={t('Действия')} className="opacity-50 group-hover:opacity-100 pointer-coarse:opacity-100 max-md:col-start-3 max-md:row-[1/4]">
                          <MoreHorizontal size={15} />
                        </Button>
                        <Dropdown.Popover placement="bottom end" className="min-w-44">
                          <Dropdown.Menu
                            onAction={(k) => {
                              if (k === 'edit') setModal({ entry: e });
                              if (k === 'delete') remove(e);
                            }}
                          >
                            <Dropdown.Item id="edit" textValue={t('Изменить')}><Label>{t('Изменить')}</Label></Dropdown.Item>
                            <Separator />
                            <Dropdown.Item id="delete" textValue={t('Удалить')} variant="danger"><Label>{t('Удалить')}</Label></Dropdown.Item>
                          </Dropdown.Menu>
                        </Dropdown.Popover>
                      </Dropdown>
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}

      <ManualEntryModal
        isOpen={!!modal}
        onOpenChange={(o) => !o && setModal(null)}
        entry={modal?.entry}
        projectId={modal?.entry ? undefined : projectId || undefined}
      />
    </>
  );
}
