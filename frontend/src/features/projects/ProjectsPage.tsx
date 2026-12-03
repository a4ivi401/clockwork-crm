import { Button, Dropdown, Label, Separator } from '@heroui/react';
import { Clock, FolderPlus, MoreHorizontal, Plus, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useDeleteProject, useMe, useProjects } from '../../api/hooks';
import type { ProjectSummary } from '../../api/types';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { EmptyState } from '../../components/EmptyState';
import { ProgressBar } from '../../components/ProgressBar';
import { SkeletonRows } from '../../components/Skeleton';
import { toastError } from '../../lib/errors';
import { hours, money, relativeTime } from '../../lib/format';
import { PageHeader } from '../layout/AppShell';
import { useTimerContext } from '../timer/TimerProvider';
import { ProjectFormModal } from './ProjectFormModal';
import { getLocale, t, tn } from '../../i18n';

type Sort = 'recent' | 'name' | 'hours';

export function ProjectsPage() {
  const { data: projects, isPending } = useProjects();
  const { data: me } = useMe();
  const { entry } = useTimerContext();
  const navigate = useNavigate();
  const remove = useDeleteProject();

  const [q, setQ] = useState('');
  const [sort, setSort] = useState<Sort>('recent');
  const [editing, setEditing] = useState<ProjectSummary | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [deleting, setDeleting] = useState<ProjectSummary | null>(null);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const filtered = (projects ?? []).filter(
      (p) => !needle || p.name.toLowerCase().includes(needle) || p.clientName.toLowerCase().includes(needle),
    );
    return filtered.sort((a, b) =>
      sort === 'name' ? a.name.localeCompare(b.name, getLocale()) : sort === 'hours' ? b.trackedSeconds - a.trackedSeconds : b.updatedAt.localeCompare(a.updatedAt),
    );
  }, [projects, q, sort]);

  const totalSeconds = (projects ?? []).reduce((s, p) => s + p.trackedSeconds, 0);
  const rateOf = (p: ProjectSummary) => p.hourlyRate ?? me?.hourlyRate ?? 0;
  const totalUsd = (projects ?? []).reduce((s, p) => s + (p.trackedSeconds / 3600) * rateOf(p), 0);

  const openNew = () => {
    setEditing(null);
    setFormOpen(true);
  };

  if (!isPending && projects?.length === 0) {
    return (
      <>
        <EmptyState
          className="pt-20"
          icon={<FolderPlus size={20} />}
          title={me?.name ? t('Добро пожаловать, {name}', { name: me.name.split(' ')[0]! }) : t('Добро пожаловать')}
          description={t('Начните с проекта — это клиент или большая работа. Внутри будут этапы, задачи и подзадачи, на которых идёт таймер.')}
          actions={
            <>
              <Button onPress={openNew}><Plus size={15} /> {t('Создать проект')}</Button>
              <Button variant="secondary" onPress={() => navigate('/profile')}>{t('Заполнить профиль')}</Button>
            </>
          }
        />
        <ProjectFormModal isOpen={formOpen} onOpenChange={setFormOpen} onSaved={(p) => navigate(`/projects/${p.id}`)} />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={t('Проекты')}
        subtitle={
          projects && (
            <span>
              {tn(projects.length, 'project')} · {t('всего')}{' '}
              <span className="num">{hours(totalSeconds)}</span> · <span className="num">{money(totalUsd)}</span>
            </span>
          )
        }
        actions={<Button onPress={openNew}><Plus size={15} /> {t('Новый проект')}</Button>}
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="flex h-10 w-full items-center gap-2 rounded-lg border border-line bg-card px-3 sm:h-9 sm:w-72">
          <Search size={15} className="text-ink-3" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('Поиск по проектам и клиентам')}
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-ink-3"
          />
        </label>
        <div className="flex items-center gap-1 text-[13px] sm:ml-auto">
          {(['recent', 'name', 'hours'] as const).map((s) => (
            <button
              key={s}
              onClick={() => setSort(s)}
              className={`rounded-md px-2.5 py-1.5 sm:py-1 ${sort === s ? 'bg-wash font-medium' : 'text-ink-2 hover:text-ink'}`}
            >
              {{ recent: t('Недавние'), name: t('По имени'), hours: t('По часам') }[s]}
            </button>
          ))}
        </div>
      </div>

      {isPending ? (
        <SkeletonRows rows={4} />
      ) : (
        <div className="overflow-hidden rounded-xl border border-line bg-card">
          <div className="grid grid-cols-[1fr_200px_110px_110px_40px] gap-4 border-b border-line px-5 py-2.5 text-xs font-medium text-ink-3 max-md:hidden">
            <span>{t('Проект')}</span>
            <span>{t('Прогресс')}</span>
            <span className="text-right">{t('Время')}</span>
            <span className="text-right">{t('Сумма')}</span>
            <span />
          </div>
          {list.map((p) => {
            const progress = p.subtaskCount ? Math.round((p.subtaskDone / p.subtaskCount) * 100) : 0;
            const live = entry?.projectId === p.id;
            return (
              <div
                key={p.id}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setEditing(p);
                  setFormOpen(true);
                }}
                className="group grid grid-cols-[1fr_200px_110px_110px_40px] items-center gap-4 border-b border-line px-5 py-3.5 last:border-0 hover:bg-[#FBFAF8] max-md:grid-cols-[minmax(0,1fr)_auto_40px] max-md:gap-2 max-md:px-4"
              >
                <Link to={`/projects/${p.id}`} className="flex min-w-0 items-center gap-3">
                  <span className="h-8 w-1 shrink-0 rounded-full" style={{ background: p.color }} />
                  <span className="flex min-w-0 flex-col">
                    <span className="flex min-w-0 items-center gap-2 text-[15px] font-medium">
                      <span className="truncate">{p.name}</span>
                      {live && <span className="size-1.5 animate-pulse rounded-full bg-timer" title={t('Идёт таймер')} />}
                    </span>
                    <span className="truncate text-[13px] text-ink-3">
                      {[p.clientName, tn(p.taskCount, 'task'), t('обновлён {when}', { when: relativeTime(p.updatedAt) })]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                </Link>
                <div className="flex items-center gap-3 max-md:hidden">
                  <ProgressBar value={progress} width={140} />
                  <span className="num text-xs text-ink-2">{progress}%</span>
                </div>
                <span className="num text-right text-sm max-md:text-[13px] max-md:text-ink-2">{hours(p.trackedSeconds)}</span>
                <span className="num text-right text-sm text-ink-2 max-md:hidden">{money((p.trackedSeconds / 3600) * rateOf(p))}</span>
                <Dropdown>
                  <Button isIconOnly variant="ghost" size="sm" aria-label={t('Действия')} className="opacity-60 group-hover:opacity-100 pointer-coarse:opacity-100">
                    <MoreHorizontal size={16} />
                  </Button>
                  <Dropdown.Popover placement="bottom end" className="min-w-52">
                    <Dropdown.Menu
                      onAction={(key) => {
                        if (key === 'open') navigate(`/projects/${p.id}`);
                        if (key === 'edit') {
                          setEditing(p);
                          setFormOpen(true);
                        }
                        if (key === 'report') navigate(`/reports/new?projectId=${p.id}`);
                        if (key === 'time') navigate(`/time?projectId=${p.id}`);
                        if (key === 'delete') setDeleting(p);
                      }}
                    >
                      <Dropdown.Item id="open" textValue={t('Открыть')}><Label>{t('Открыть')}</Label></Dropdown.Item>
                      <Dropdown.Item id="edit" textValue={t('Редактировать')}><Label>{t('Редактировать')}</Label></Dropdown.Item>
                      <Dropdown.Item id="report" textValue={t('Сформировать отчёт')}><Label>{t('Сформировать отчёт')}</Label></Dropdown.Item>
                      <Dropdown.Item id="time" textValue={t('Журнал времени')}>
                        <Clock size={14} className="text-ink-3" />
                        <Label>{t('Журнал времени')}</Label>
                      </Dropdown.Item>
                      <Separator />
                      <Dropdown.Item id="delete" textValue={t('Удалить')} variant="danger"><Label>{t('Удалить…')}</Label></Dropdown.Item>
                    </Dropdown.Menu>
                  </Dropdown.Popover>
                </Dropdown>
              </div>
            );
          })}
          {list.length === 0 && <div className="px-5 py-10 text-center text-sm text-ink-3">{t('Ничего не найдено')}</div>}
        </div>
      )}

      <ProjectFormModal
        isOpen={formOpen}
        onOpenChange={setFormOpen}
        project={editing}
        onSaved={(p) => !editing && navigate(`/projects/${p.id}`)}
        onDelete={() => {
          setFormOpen(false);
          setDeleting(editing);
        }}
      />
      <DeleteProjectDialog
        project={deleting}
        onClose={() => setDeleting(null)}
        onConfirm={(p) => remove.mutateAsync(p.id).catch((e) => toastError(e, t('Не удалось удалить проект')))}
      />
    </>
  );
}

export function DeleteProjectDialog({
  project,
  onClose,
  onConfirm,
}: {
  project: Pick<ProjectSummary, 'id' | 'name'> & Partial<ProjectSummary> | null;
  onClose: () => void;
  onConfirm: (p: NonNullable<typeof project>) => Promise<unknown>;
}) {
  return (
    <ConfirmDialog
      isOpen={!!project}
      onOpenChange={(o) => !o && onClose()}
      title={t('Удалить «{name}»?', { name: project?.name ?? '' })}
      description={
        <>
          {t('Будут удалены все этапы, задачи, подзадачи, артефакты')}
          {project?.trackedSeconds ? <> {t('и')} <span className="num">{hours(project.trackedSeconds)}</span> {t('записанного времени')}</> : t(' и записи времени')}.
          {' '}{t('Сохранённые отчёты останутся в истории. Действие нельзя отменить.')}
        </>
      }
      confirmText={project?.name}
      confirmLabel={t('Удалить навсегда')}
      onConfirm={() => (project ? onConfirm(project) : undefined)}
    />
  );
}

