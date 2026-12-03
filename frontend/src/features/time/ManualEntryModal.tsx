import { Button, Input, Label, TextField } from '@heroui/react';
import { useEffect, useMemo, useState } from 'react';
import { useProject, useProjects, useTimeEntryActions } from '../../api/hooks';
import type { TimeEntry } from '../../api/types';
import { AppModal } from '../../components/AppModal';
import { toastError } from '../../lib/errors';
import { humanDuration, isoDate } from '../../lib/format';
import { t } from '../../i18n';

interface Props {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  projectId?: string;
  subtaskId?: string;
  /** Edit an existing entry instead of creating one. */
  entry?: TimeEntry | null;
}

const hm = (d: Date) => d.toTimeString().slice(0, 5);
const selectCls =
  'h-9 w-full rounded-lg border border-line bg-card px-2.5 text-sm outline-none focus:border-ink disabled:opacity-50';

/** Add / edit a time entry by hand (frame 14). */
export function ManualEntryModal({ isOpen, onOpenChange, projectId: initialProject, subtaskId: initialSubtask, entry }: Props) {
  const { data: projects = [] } = useProjects();
  const [projectId, setProjectId] = useState('');
  const [subtaskId, setSubtaskId] = useState('');
  const [date, setDate] = useState(isoDate(new Date()));
  const [from, setFrom] = useState('09:00');
  const [to, setTo] = useState('10:00');
  const [note, setNote] = useState('');
  const { data: tree } = useProject(projectId || undefined);
  const actions = useTimeEntryActions();

  useEffect(() => {
    if (!isOpen) return;
    if (entry) {
      const s = new Date(entry.startedAt);
      const e = entry.endedAt ? new Date(entry.endedAt) : new Date();
      setProjectId(entry.projectId);
      setSubtaskId(entry.subtaskId);
      setDate(isoDate(s));
      setFrom(hm(s));
      setTo(hm(e));
      setNote(entry.note);
    } else {
      const now = new Date();
      const start = new Date(now.getTime() - 3600_000);
      setProjectId(initialProject ?? '');
      setSubtaskId(initialSubtask ?? '');
      setDate(isoDate(start));
      setFrom(hm(start));
      setTo(hm(now));
      setNote('');
    }
  }, [isOpen, entry, initialProject, initialSubtask]);

  const options = useMemo(
    () =>
      (tree?.stages ?? []).flatMap((s) =>
        s.tasks.map((t) => ({ label: `${s.name} · ${t.title}`, subtasks: t.subtasks })),
      ),
    [tree],
  );

  // End before start means the interval crosses midnight.
  const range = useMemo(() => {
    const [y, m, d] = date.split('-').map(Number) as [number, number, number];
    const [fh, fm] = from.split(':').map(Number) as [number, number];
    const [th, tm] = to.split(':').map(Number) as [number, number];
    const start = new Date(y, m - 1, d, fh, fm);
    let end = new Date(y, m - 1, d, th, tm);
    if (end <= start) end = new Date(end.getTime() + 86_400_000);
    return { start, end, seconds: (end.getTime() - start.getTime()) / 1000 };
  }, [date, from, to]);

  const future = range.end.getTime() > Date.now() + 60_000;
  const valid = !!subtaskId && !!date && !!from && !!to && !future && range.seconds <= 86_400;
  const pending = actions.create.isPending || actions.update.isPending;

  const submit = () => {
    if (!valid) return;
    const body = { subtaskId, startedAt: range.start.toISOString(), endedAt: range.end.toISOString(), note };
    const done = { onSuccess: () => onOpenChange(false), onError: (e: unknown) => toastError(e, t('Не удалось сохранить запись')) };
    if (entry) actions.update.mutate({ id: entry.id, ...body, endedAt: entry.endedAt ? body.endedAt : undefined }, done);
    else actions.create.mutate(body, done);
  };

  return (
    <AppModal
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={entry ? t('Изменить запись') : t('Добавить время вручную')}
      subtitle={entry ? undefined : t('Если забыли запустить таймер. Запись попадёт в отчёт как обычная.')}
      width={480}
      isDismissable={false}
      footer={
        <>
          <Button variant="secondary" onPress={() => onOpenChange(false)}>{t('Отмена')}</Button>
          <Button isDisabled={!valid} isPending={pending} onPress={submit}>
            {entry ? t('Сохранить') : t('Добавить {duration}', { duration: humanDuration(range.seconds) })}
          </Button>
        </>
      }
    >
      {!initialProject && !entry && (
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-ink-2">{t('Проект')}</span>
          <select
            className={selectCls}
            value={projectId}
            onChange={(e) => {
              setProjectId(e.target.value);
              setSubtaskId('');
            }}
            autoFocus
          >
            <option value="">{t('Выберите проект…')}</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </label>
      )}
      <label className="flex flex-col gap-1.5">
        <span className="text-xs font-medium text-ink-2">{t('Подзадача')}</span>
        <select className={selectCls} value={subtaskId} onChange={(e) => setSubtaskId(e.target.value)} disabled={!projectId}>
          <option value="">{t('Выберите подзадачу…')}</option>
          {options.map((o) => (
            <optgroup key={o.label} label={o.label}>
              {o.subtasks.map((s) => (
                <option key={s.id} value={s.id}>{s.title}</option>
              ))}
            </optgroup>
          ))}
        </select>
        {tree && options.every((o) => o.subtasks.length === 0) && (
          <span className="text-xs text-ink-3">{t('В проекте пока нет подзадач — время пишется на подзадачи.')}</span>
        )}
      </label>
      <div className="grid grid-cols-[1.3fr_1fr_1fr] gap-3 max-sm:grid-cols-2">
        <label className="flex min-w-0 flex-col gap-1.5 max-sm:col-span-2">
          <span className="text-xs font-medium text-ink-2">{t('Дата')}</span>
          <input type="date" className={`${selectCls} num`} value={date} max={isoDate(new Date())} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-ink-2">{t('С')}</span>
          <input type="time" className={`${selectCls} num`} value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-ink-2">{t('До')}</span>
          <input type="time" className={`${selectCls} num`} value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>
      <div className="flex items-center justify-between rounded-lg bg-canvas px-3 py-2 text-[13px]">
        <span className="text-ink-2">{t('Длительность')}{range.end.getDate() !== range.start.getDate() ? t(' (через полночь)') : ''}</span>
        <span className={`num font-medium ${future ? 'text-timer' : ''}`}>
          {future ? t('Время в будущем') : humanDuration(range.seconds)}
        </span>
      </div>
      <TextField value={note} onChange={setNote}>
        <Label className="text-xs font-medium text-ink-2">{t('Комментарий (попадает в отчёт)')}</Label>
        <Input placeholder={t('Необязательно')} maxLength={1000} />
      </TextField>
    </AppModal>
  );
}
