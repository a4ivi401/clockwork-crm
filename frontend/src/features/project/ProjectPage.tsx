import { Button, Dropdown, Label, Separator } from '@heroui/react';
import { ChevronRight, FileSpreadsheet, GripVertical, MoreHorizontal, Pencil, Play, Plus, Square } from 'lucide-react';
import { useEffect, useMemo, useState, type DragEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ApiError } from '../../api/client';
import { useDeleteProject, useMe, useProject, useSaveProject, useTimeEntries } from '../../api/hooks';
import type { ProjectTree, StageNode, Subtask, TaskNode } from '../../api/types';
import { CheckBox } from '../../components/CheckBox';
import { InlineAdd } from '../../components/InlineAdd';
import { InlineEdit } from '../../components/InlineEdit';
import { ProgressBar } from '../../components/ProgressBar';
import { SkeletonRows } from '../../components/Skeleton';
import { toastError } from '../../lib/errors';
import { clock, hours, money, relativeDay, time } from '../../lib/format';
import { deleteWithUndo, useHiddenIds } from '../../lib/undoableDelete';
import { NotFound } from '../layout/NotFound';
import { DeleteProjectDialog } from '../projects/ProjectsPage';
import { ProjectFormModal } from '../projects/ProjectFormModal';
import { ManualEntryModal } from '../time/ManualEntryModal';
import { ElapsedClock, useTimerContext } from '../timer/TimerProvider';
import { useProjectMutations } from './useProjectMutations';
import { t, tn } from '../../i18n';

type Drag = { kind: 'task'; task: TaskNode } | { kind: 'subtask'; task: TaskNode; subtaskId: string } | { kind: 'stage'; stage: StageNode };
let drag: Drag | null = null; // native DnD payloads are strings; keep the object here

export function ProjectPage() {
  const { id = '' } = useParams();
  const { data: tree, isPending, error } = useProject(id);
  const hidden = useHiddenIds();
  const navigate = useNavigate();
  const removeProject = useDeleteProject();
  const saveProject = useSaveProject();
  const m = useProjectMutations(id);
  const { entry } = useTimerContext();

  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [manual, setManual] = useState<{ subtaskId?: string } | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  // Expand the task with the running timer on first load.
  useEffect(() => {
    if (entry?.projectId === id) setExpanded((s) => new Set(s).add(entry.taskId));
  }, [entry?.taskId, entry?.projectId, id]);

  const view = useMemo<ProjectTree | undefined>(
    () =>
      tree && {
        ...tree,
        stages: tree.stages
          .filter((s) => !hidden.has(s.id))
          .map((s) => ({
            ...s,
            tasks: s.tasks.filter((t) => !hidden.has(t.id)).map((t) => ({ ...t, subtasks: t.subtasks.filter((st) => !hidden.has(st.id)) })),
          })),
      },
    [tree, hidden],
  );

  if (error instanceof ApiError && error.status === 404) return <NotFound title={t('Проект не найден')} />;
  if (isPending || !view) return <SkeletonRows rows={5} />;

  const toggle = (taskId: string) =>
    setExpanded((s) => {
      const n = new Set(s);
      if (n.has(taskId)) n.delete(taskId);
      else n.add(taskId);
      return n;
    });

  return (
    <>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3 md:mb-6 md:gap-4">
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="text-[13px] text-ink-3">
            <Link to="/projects" className="hover:text-ink-2">{t('Проекты')}</Link> / {view.clientName || t('Без клиента')}
          </div>
          <div className="flex items-center gap-3">
            <span className="size-3 shrink-0 rounded-full" style={{ background: view.color }} />
            <h1 className="min-w-0 text-[22px] leading-tight font-semibold tracking-[-0.02em] break-words md:text-[26px]">
              <InlineEdit value={view.name} onSave={(name) => saveProject.mutate({ id: view.id, name }, { onError: (e) => toastError(e) })} />
            </h1>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" onPress={() => setEditOpen(true)}><Pencil size={14} /> {t('Редактировать')}</Button>
          <Button variant="secondary" onPress={() => navigate(`/reports/new?projectId=${view.id}`)}>
            <FileSpreadsheet size={14} /> {t('Отчёт')}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_320px] items-start gap-8 max-lg:grid-cols-1 max-lg:gap-6">
        <div className="flex min-w-0 flex-col gap-6">
          {view.stages.map((stage) => (
            <StageSection
              key={stage.id}
              project={view}
              stage={stage}
              expanded={expanded}
              onToggle={toggle}
              m={m}
              onManual={(subtaskId) => setManual({ subtaskId })}
            />
          ))}
          <InlineAdd
            label={t('Этап')}
            placeholder={t('Название этапа')}
            keepOpen={false}
            onAdd={(name) => m.work.createStage.mutateAsync({ projectId: view.id, name }).catch((e) => toastError(e))}
            className="self-start"
          />
        </div>
        <SummaryAside project={view} onManual={() => setManual({})} />
      </div>

      <ProjectFormModal
        isOpen={editOpen}
        onOpenChange={setEditOpen}
        project={view}
        onDelete={() => {
          setEditOpen(false);
          setDeleteOpen(true);
        }}
      />
      <DeleteProjectDialog
        project={deleteOpen ? view : null}
        onClose={() => setDeleteOpen(false)}
        onConfirm={(p) =>
          removeProject
            .mutateAsync(p.id)
            .then(() => navigate('/projects'))
            .catch((e) => toastError(e, t('Не удалось удалить проект')))
        }
      />
      <ManualEntryModal isOpen={!!manual} onOpenChange={(o) => !o && setManual(null)} projectId={view.id} subtaskId={manual?.subtaskId} />
    </>
  );
}

function StageSection({
  project,
  stage,
  expanded,
  onToggle,
  m,
  onManual,
}: {
  project: ProjectTree;
  stage: StageNode;
  expanded: Set<string>;
  onToggle: (id: string) => void;
  m: ReturnType<typeof useProjectMutations>;
  onManual: (subtaskId: string) => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [over, setOver] = useState(false);
  const { entry } = useTimerContext();

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (drag?.kind === 'task') void m.moveTask(drag.task, stage, null);
    if (drag?.kind === 'stage') void m.moveStage(project.stages, drag.stage, stage.id);
    drag = null;
  };

  return (
    <section
      className="flex flex-col gap-2"
      onDragOver={(e) => {
        if (drag?.kind === 'task' || drag?.kind === 'stage') {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
    >
      <div
        className={`group flex items-center gap-2 rounded-lg px-1 py-1 sm:gap-3 ${over ? 'bg-wash' : ''}`}
        draggable={!renaming}
        onDragStart={(e) => {
          drag = { kind: 'stage', stage };
          e.dataTransfer.effectAllowed = 'move';
        }}
      >
        <GripVertical size={14} className="shrink-0 cursor-grab text-ink-3 opacity-0 group-hover:opacity-100 pointer-coarse:hidden" />
        <h2 className="min-w-0 truncate text-[15px] font-semibold">
          <InlineEdit
            value={stage.name}
            editing={renaming}
            onEditingChange={setRenaming}
            onSave={(name) => m.work.updateStage.mutate({ id: stage.id, name }, { onError: (e) => toastError(e) })}
          />
        </h2>
        <span className="shrink-0 text-xs whitespace-nowrap text-ink-3 max-sm:hidden">
          {tn(stage.tasks.length, 'task')}
        </span>
        <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-3">
          <span className="max-sm:hidden"><ProgressBar value={stage.progress} width={80} height={4} /></span>
          <span className="num text-right text-xs text-ink-2 sm:w-10">{stage.progress}%</span>
          <span className="num text-right text-[13px] text-ink-2 sm:w-20">
            <LiveTotal seconds={stage.trackedSeconds} active={stage.tasks.some((t) => t.id === entry?.taskId)} />
          </span>
          <Dropdown>
            <Button isIconOnly variant="ghost" size="sm" aria-label={t('Действия с этапом')}>
              <MoreHorizontal size={15} />
            </Button>
            <Dropdown.Popover placement="bottom end" className="min-w-48">
              <Dropdown.Menu
                onAction={(key) => {
                  if (key === 'rename') setRenaming(true);
                  if (key === 'delete') {
                    if (project.stages.length <= 1) return toastError(new Error(t('Нельзя удалить единственный этап')), t('Удаление этапа'));
                    deleteWithUndo({
                      id: stage.id,
                      title: t('Этап «{name}» удалён', { name: stage.name }),
                      description: stage.tasks.length ? t('Вместе с задачами и их временем') : undefined,
                      perform: () => m.work.deleteStage.mutateAsync(stage.id),
                      onError: (e) => toastError(e, t('Не удалось удалить этап')),
                    });
                  }
                }}
              >
                <Dropdown.Item id="rename" textValue={t('Переименовать')}><Label>{t('Переименовать')}</Label></Dropdown.Item>
                <Separator />
                <Dropdown.Item id="delete" textValue={t('Удалить')} variant="danger"><Label>{t('Удалить этап')}</Label></Dropdown.Item>
              </Dropdown.Menu>
            </Dropdown.Popover>
          </Dropdown>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-line bg-card">
        {stage.tasks.map((task) => (
          <TaskRow
            key={task.id}
            project={project}
            stage={stage}
            task={task}
            open={expanded.has(task.id)}
            onToggle={() => onToggle(task.id)}
            m={m}
            onManual={onManual}
          />
        ))}
        <InlineAdd
          label={t('Задача')}
          placeholder={t('Название задачи')}
          onAdd={(title) => m.work.createTask.mutateAsync({ stageId: stage.id, title }).catch((e) => toastError(e))}
          className="mx-2 my-1.5"
        />
      </div>
    </section>
  );
}

function TaskRow({
  project,
  stage,
  task,
  open,
  onToggle,
  m,
  onManual,
}: {
  project: ProjectTree;
  stage: StageNode;
  task: TaskNode;
  open: boolean;
  onToggle: () => void;
  m: ReturnType<typeof useProjectMutations>;
  onManual: (subtaskId: string) => void;
}) {
  const navigate = useNavigate();
  const { entry } = useTimerContext();
  const [renaming, setRenaming] = useState(false);
  const [dropHint, setDropHint] = useState(false);
  const running = entry?.taskId === task.id;
  const doneCount = task.subtasks.filter((s) => s.isDone).length;
  const otherStages = project.stages.filter((s) => s.id !== stage.id);

  return (
    <div className={`border-b border-line last:border-b-0 ${dropHint ? 'shadow-[inset_0_2px_0_#1B1B1F]' : ''}`}>
      <div
        role="button"
        tabIndex={0}
        draggable={!renaming}
        onDragStart={(e) => {
          drag = { kind: 'task', task };
          e.dataTransfer.effectAllowed = 'move';
          e.stopPropagation();
        }}
        onDragOver={(e) => {
          if (drag?.kind === 'task' && drag.task.id !== task.id) {
            e.preventDefault();
            e.stopPropagation();
            setDropHint(true);
          }
        }}
        onDragLeave={() => setDropHint(false)}
        onDrop={(e) => {
          setDropHint(false);
          if (drag?.kind !== 'task') return;
          e.preventDefault();
          e.stopPropagation();
          void m.moveTask(drag.task, stage, task.id);
          drag = null;
        }}
        onClick={onToggle}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === 'Enter') navigate(`/tasks/${task.id}`);
          if (e.key === ' ') {
            e.preventDefault();
            onToggle();
          }
          if (e.key === 'F2') setRenaming(true);
        }}
        className="group flex cursor-pointer items-center gap-2 py-2.5 pr-2 pl-3 outline-none hover:bg-[#FBFAF8] focus-visible:bg-wash sm:gap-3 sm:px-4 sm:py-3"
      >
        <ChevronRight size={15} className={`shrink-0 text-ink-3 transition-transform ${open ? 'rotate-90' : ''}`} />
        {task.subtasks.length === 0 && (
          <CheckBox checked={task.isDone} onChange={(v) => void m.toggleTask(task.id, v)} label={t('Задача выполнена')} />
        )}
        <span className={`min-w-0 flex-1 truncate text-sm font-medium ${task.progress === 100 ? 'text-ink-3' : ''}`}>
          <InlineEdit
            value={task.title}
            editing={renaming}
            onEditingChange={setRenaming}
            onSave={(title) => m.work.updateTask.mutate({ id: task.id, title }, { onError: (e) => toastError(e) })}
          />
        </span>
        {running && <span className="size-1.5 shrink-0 animate-pulse rounded-full bg-timer" />}
        <span className="num shrink-0 text-right text-xs text-ink-3 sm:w-12">
          {task.subtasks.length ? `${doneCount}/${task.subtasks.length}` : ''}
        </span>
        <span className="max-sm:hidden"><ProgressBar value={task.progress} width={72} height={4} /></span>
        <span className={`num shrink-0 text-right text-[13px] sm:w-20 ${running ? 'text-timer' : 'text-ink-2'}`}>
          {running && entry ? <ElapsedClock startedAt={entry.startedAt} base={task.trackedSeconds - liveSeconds(entry.startedAt)} /> : clock(task.trackedSeconds)}
        </span>
        <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
          <Dropdown>
            <Button isIconOnly variant="ghost" size="sm" aria-label={t('Действия с задачей')} className="opacity-50 group-hover:opacity-100 pointer-coarse:opacity-100">
              <MoreHorizontal size={15} />
            </Button>
            <Dropdown.Popover placement="bottom end" className="min-w-56">
              <Dropdown.Menu
                onAction={(key) => {
                  if (key === 'open') navigate(`/tasks/${task.id}`);
                  if (key === 'rename') setRenaming(true);
                  if (key === 'add') {
                    if (!open) onToggle();
                  }
                  if (key === 'done') void m.work.updateTask.mutate({ id: task.id, isDone: !task.isDone });
                  if (key === 'delete')
                    deleteWithUndo({
                      id: task.id,
                      title: t('Задача «{name}» удалена', { name: task.title }),
                      perform: () => m.work.deleteTask.mutateAsync(task.id),
                      onError: (e) => toastError(e, t('Не удалось удалить задачу')),
                    });
                }}
              >
                <Dropdown.Item id="open" textValue={t('Открыть задачу')}><Label>{t('Открыть задачу')}</Label></Dropdown.Item>
                <Dropdown.Item id="rename" textValue={t('Переименовать')}><Label>{t('Переименовать')}</Label></Dropdown.Item>
                <Dropdown.Item id="add" textValue={t('Добавить подзадачу')}><Label>{t('Добавить подзадачу')}</Label></Dropdown.Item>
                {otherStages.length > 0 ? (
                  <Dropdown.SubmenuTrigger>
                    <Dropdown.Item id="move" textValue={t('Перенести в этап')}>
                      <Label>{t('Перенести в этап')}</Label>
                      <Dropdown.SubmenuIndicator />
                    </Dropdown.Item>
                    <Dropdown.Popover className="min-w-48">
                      <Dropdown.Menu
                        onAction={(key) => {
                          const target = project.stages.find((s) => s.id === key);
                          if (target) void m.moveTask(task, target, null);
                        }}
                      >
                        {otherStages.map((s) => (
                          <Dropdown.Item key={s.id} id={s.id} textValue={s.name}><Label>{s.name}</Label></Dropdown.Item>
                        ))}
                      </Dropdown.Menu>
                    </Dropdown.Popover>
                  </Dropdown.SubmenuTrigger>
                ) : null}
                <Separator />
                <Dropdown.Item id="delete" textValue={t('Удалить')} variant="danger"><Label>{t('Удалить задачу')}</Label></Dropdown.Item>
              </Dropdown.Menu>
            </Dropdown.Popover>
          </Dropdown>
        </span>
      </div>

      {open && (
        <div className="flex flex-col gap-0.5 bg-[#FBFAF8] px-2 pt-1 pb-2 sm:px-4 sm:pl-11">
          {task.subtasks.map((s) => (
            <SubtaskRow key={s.id} task={task} subtask={s} m={m} onManual={onManual} />
          ))}
          <InlineAdd
            label={t('Подзадача')}
            placeholder={t('Что нужно сделать?')}
            leading={<span className="size-4 rounded-[5px] border-[1.5px] border-[#C9C6BE]" />}
            onAdd={(title) => m.work.createSubtask.mutateAsync({ taskId: task.id, title }).catch((e) => toastError(e))}
          />
          <Link to={`/tasks/${task.id}`} className="self-start px-2.5 py-2 text-xs text-ink-3 hover:text-ink sm:py-1">
            {t('Открыть задачу и артефакты →')}
          </Link>
        </div>
      )}
    </div>
  );
}

/** Aggregated seconds that keep ticking while the running timer belongs to this item. */
function LiveTotal({ seconds, active }: { seconds: number; active: boolean }) {
  const { entry } = useTimerContext();
  if (!active || !entry) return <>{clock(seconds)}</>;
  return <ElapsedClock startedAt={entry.startedAt} base={seconds - liveSeconds(entry.startedAt)} />;
}

const liveSeconds = (startedAt: string) => Math.max(0, (Date.now() - new Date(startedAt).getTime()) / 1000);

function SubtaskRow({ task, subtask, m, onManual }: { task: TaskNode; subtask: Subtask; m: ReturnType<typeof useProjectMutations>; onManual: (id: string) => void }) {
  const { entry, isRunning, toggle } = useTimerContext();
  const [hint, setHint] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const running = isRunning(subtask.id);

  return (
    <div
      draggable={!renaming}
      onDragStart={(e) => {
        drag = { kind: 'subtask', task, subtaskId: subtask.id };
        e.dataTransfer.effectAllowed = 'move';
        e.stopPropagation();
      }}
      onDragOver={(e) => {
        if (drag?.kind === 'subtask' && drag.task.id === task.id && drag.subtaskId !== subtask.id) {
          e.preventDefault();
          e.stopPropagation();
          setHint(true);
        }
      }}
      onDragLeave={() => setHint(false)}
      onDrop={(e) => {
        setHint(false);
        if (drag?.kind !== 'subtask') return;
        e.preventDefault();
        e.stopPropagation();
        void m.moveSubtask(task, drag.subtaskId, subtask.id);
        drag = null;
      }}
      className={`group flex items-center gap-2 rounded-lg py-1.5 pr-1 pl-2.5 sm:gap-3 sm:py-2 sm:pr-2.5 ${running ? 'bg-timer-soft' : 'hover:bg-wash'} ${hint ? 'shadow-[inset_0_2px_0_#1B1B1F]' : ''}`}
    >
      <CheckBox checked={subtask.isDone} onChange={(v) => void m.toggleSubtask(task.id, subtask.id, v)} label={t('Подзадача выполнена')} size={16} />
      <span className={`min-w-0 flex-1 truncate text-sm ${subtask.isDone ? 'text-ink-3 line-through' : ''}`}>
        <InlineEdit
          value={subtask.title}
          editing={renaming}
          onEditingChange={setRenaming}
          onSave={(title) => m.work.updateSubtask.mutate({ id: subtask.id, title }, { onError: (e) => toastError(e) })}
        />
      </span>
      <Dropdown>
        <Button isIconOnly variant="ghost" size="sm" aria-label={t('Действия с подзадачей')} className="size-7 min-w-7 opacity-0 group-hover:opacity-100 pointer-coarse:size-9 pointer-coarse:min-w-9 pointer-coarse:opacity-60">
          <MoreHorizontal size={14} />
        </Button>
        <Dropdown.Popover placement="bottom end" className="min-w-52">
          <Dropdown.Menu
            onAction={(key) => {
              if (key === 'manual') onManual(subtask.id);
              if (key === 'rename') setRenaming(true);
              if (key === 'delete')
                deleteWithUndo({
                  id: subtask.id,
                  title: t('Подзадача «{name}» удалена', { name: subtask.title }),
                  description: subtask.trackedSeconds ? t('Вместе с {hours} записанного времени', { hours: hours(subtask.trackedSeconds) }) : undefined,
                  perform: () => m.work.deleteSubtask.mutateAsync(subtask.id),
                  onError: (e) => toastError(e, t('Не удалось удалить подзадачу')),
                });
            }}
          >
            <Dropdown.Item id="manual" textValue={t('Добавить время вручную')}><Label>{t('Добавить время вручную')}</Label></Dropdown.Item>
            <Dropdown.Item id="rename" textValue={t('Переименовать')}><Label>{t('Переименовать')}</Label></Dropdown.Item>
            <Separator />
            <Dropdown.Item id="delete" textValue={t('Удалить')} variant="danger"><Label>{t('Удалить')}</Label></Dropdown.Item>
          </Dropdown.Menu>
        </Dropdown.Popover>
      </Dropdown>
      <span className={`num shrink-0 text-right text-[13px] sm:w-16 ${running ? 'font-medium text-timer' : 'text-ink-3'}`}>
        {running && entry ? (
          <ElapsedClock startedAt={entry.startedAt} base={subtask.trackedSeconds - liveSeconds(entry.startedAt)} />
        ) : (
          clock(subtask.trackedSeconds)
        )}
      </span>
      <button
        type="button"
        onClick={() => void toggle(subtask.id)}
        aria-label={running ? t('Остановить таймер') : t('Запустить таймер')}
        className={`flex size-9 shrink-0 items-center justify-center rounded-full transition-colors sm:size-7 ${
          running ? 'bg-timer text-white' : 'border border-line bg-card text-ink-2 hover:border-ink hover:text-ink'
        }`}
      >
        {running ? <Square size={10} fill="currentColor" /> : <Play size={11} fill="currentColor" className="ml-0.5" />}
      </button>
    </div>
  );
}

function SummaryAside({ project, onManual }: { project: ProjectTree; onManual: () => void }) {
  const { data: me } = useMe();
  const { data: entries = [] } = useTimeEntries({ projectId: project.id });
  const navigate = useNavigate();
  const rate = project.hourlyRate ?? me?.hourlyRate ?? 0;
  const counts = project.stages.flatMap((s) => s.tasks).reduce(
    (a, t) => ({ tasks: a.tasks + 1, done: a.done + (t.progress === 100 ? 1 : 0) }),
    { tasks: 0, done: 0 },
  );

  return (
    <aside className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-24">
      <div className="flex flex-col gap-4 rounded-xl border border-line bg-card p-5">
        <div className="flex items-baseline justify-between">
          <span className="text-[13px] text-ink-2">{t('Прогресс')}</span>
          <span className="num text-2xl font-medium">{project.progress}%</span>
        </div>
        <ProgressBar value={project.progress} width="100%" />
        <div className="text-xs text-ink-3">
          {t('Готово {done} из {total}', { done: counts.done, total: tn(counts.tasks, 'task') })}
        </div>
        <div className="grid grid-cols-2 gap-3 border-t border-line pt-4">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs text-ink-3">{t('Время')}</span>
            <span className="num text-[17px] font-medium">{hours(project.trackedSeconds)}</span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-xs text-ink-3">{t('Сумма')}</span>
            <span className="num text-[17px] font-medium">{money((project.trackedSeconds / 3600) * rate)}</span>
          </div>
        </div>
        <div className="text-xs text-ink-3">
          {t('Ставка')} <span className="num">{t('${rate}/ч', { rate })}</span> {project.hourlyRate === null ? t('· из профиля') : t('· своя для проекта')}
        </div>
        <div className="flex flex-col gap-2">
          <Button className="w-full" onPress={() => navigate(`/reports/new?projectId=${project.id}`)}>
            <FileSpreadsheet size={14} /> {t('Сформировать отчёт')}
          </Button>
          <Button variant="secondary" className="w-full" onPress={onManual}><Plus size={14} /> {t('Добавить время вручную')}</Button>
        </div>
      </div>

      <div className="flex flex-col rounded-xl border border-line bg-card">
        <div className="flex items-center justify-between px-5 pt-4 pb-2">
          <span className="text-[13px] font-medium">{t('Последние записи')}</span>
          <Link to={`/time?projectId=${project.id}`} className="text-xs text-ink-3 hover:text-ink">{t('Все →')}</Link>
        </div>
        {entries.slice(0, 6).map((e) => (
          <div key={e.id} className="flex items-center gap-3 border-t border-line px-5 py-2.5">
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-[13px]">{e.subtaskTitle}</span>
              <span className="text-xs text-ink-3">
                {relativeDay(e.startedAt)}, {time(e.startedAt)}
                {e.endedAt ? `–${time(e.endedAt)}` : t(' — сейчас')}
              </span>
            </div>
            <span className={`num text-xs ${e.endedAt ? 'text-ink-2' : 'text-timer'}`}>
              {e.endedAt ? clock(e.seconds) : <ElapsedClock startedAt={e.startedAt} />}
            </span>
          </div>
        ))}
        {entries.length === 0 && <div className="border-t border-line px-5 py-4 text-xs text-ink-3">{t('Пока нет записей')}</div>}
      </div>
    </aside>
  );
}
