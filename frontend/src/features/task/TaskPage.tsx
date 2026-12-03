import { Button } from '@heroui/react';
import { useQueryClient } from '@tanstack/react-query';
import { ReactFlowProvider } from '@xyflow/react';
import { FilePlus, Network, Play, Square, Upload } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { ApiError } from '../../api/client';
import { useArtifactActions, useGraph, useProject, useTask, useWorkItems } from '../../api/hooks';
import { keys } from '../../api/keys';
import type { Artifact, TaskDetails } from '../../api/types';
import { CheckBox } from '../../components/CheckBox';
import { EmptyState } from '../../components/EmptyState';
import { InlineAdd } from '../../components/InlineAdd';
import { InlineEdit } from '../../components/InlineEdit';
import { ProgressBar } from '../../components/ProgressBar';
import { toastError } from '../../lib/errors';
import { clock } from '../../lib/format';
import { taskProgress } from '../../lib/progress';
import { deleteWithUndo, useHiddenIds } from '../../lib/undoableDelete';
import { NotFound } from '../layout/NotFound';
import { ElapsedClock, useTimerContext } from '../timer/TimerProvider';
import { ArtifactEditor } from './ArtifactEditor';
import { ArtifactGraph } from './ArtifactGraph';
import { isTextImport, titleFromFileName, titleFromMarkdown } from './artifactKinds';
import { NewArtifactModal, type NewArtifactValues } from './NewArtifactModal';
import { t } from '../../i18n';

export default function TaskPage() {
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const { data: task, error, isPending } = useTask(id);
  const { data: project } = useProject(task?.projectId);
  const { data: graph } = useGraph(id);
  const hidden = useHiddenIds();
  const actions = useArtifactActions(id);
  const [newOpen, setNewOpen] = useState(false);
  const [initial, setInitial] = useState<Partial<NewArtifactValues> | null>(null);

  const activeId = params.get('artifact');
  const setActive = (aid: string | null) =>
    setParams((p) => {
      const n = new URLSearchParams(p);
      if (aid) n.set('artifact', aid);
      else n.delete('artifact');
      return n;
    }, { replace: true });

  const visible = useMemo(
    () =>
      graph && {
        artifacts: graph.artifacts.filter((a) => !hidden.has(a.id)),
        links: graph.links.filter((l) => !hidden.has(l.sourceId) && !hidden.has(l.targetId)),
      },
    [graph, hidden],
  );
  const active = visible?.artifacts.find((a) => a.id === activeId) ?? null;

  if (error instanceof ApiError && error.status === 404) return <NotFound title={t('Задача не найдена')} />;
  if (isPending || !task) return null;

  const stage = project?.stages.find((s) => s.id === task.stageId);

  // Place new nodes to the right of the rightmost one.
  const nextPosition = (offset = 0) => {
    const xs = visible?.artifacts ?? [];
    const maxX = xs.length ? Math.max(...xs.map((a) => a.posX)) : -260;
    const y = xs.length ? xs[xs.length - 1]!.posY : 0;
    return { posX: maxX + 280 * (offset + 1), posY: y };
  };

  const create = async (v: NewArtifactValues, onProgress: (f: number) => void) => {
    const pos = nextPosition();
    try {
      const a = v.file
        ? await actions.upload.mutateAsync({ file: v.file, title: v.title, kind: v.kind, ...pos, onProgress })
        : await actions.create.mutateAsync({ title: v.title, kind: v.kind, content: v.content, ...pos });
      await Promise.all(v.linkTo.map((target) => actions.link.mutateAsync({ sourceId: target, targetId: a.id })));
      setActive(a.id);
    } catch (e) {
      toastError(e, t('Не удалось создать артефакт'));
      throw e;
    }
  };

  const remove = (a: Artifact) => {
    if (a.id === activeId) setActive(null);
    deleteWithUndo({
      id: a.id,
      title: t('Артефакт «{name}» удалён', { name: a.title }),
      perform: () => actions.remove.mutateAsync(a.id),
      onError: (e) => toastError(e, t('Не удалось удалить артефакт')),
    });
  };

  /** One file → the "new artifact" modal, pre-filled. Several → uploaded right away, side by side. */
  const importFiles = async (files: File[]) => {
    if (files.length === 1) {
      const file = files[0]!;
      if (isTextImport(file.name) && file.size <= 1_000_000) {
        const text = await file.text();
        setInitial({ kind: 'doc', content: text, title: titleFromMarkdown(text, file.name) });
      } else {
        setInitial({ kind: 'doc', file, title: titleFromFileName(file.name) });
      }
      setNewOpen(true);
      return;
    }
    const base = nextPosition();
    for (const [i, file] of files.entries()) {
      try {
        await actions.upload.mutateAsync({ file, kind: 'doc', posX: base.posX + 280 * i, posY: base.posY });
      } catch (e) {
        toastError(e, t('Не удалось загрузить «{name}»', { name: file.name }));
      }
    }
  };

  return (
    <div className="-mx-4 -mt-5 flex flex-col md:-mx-6 md:-mt-8 md:-mb-16 md:h-[calc(100dvh-65px)] md:flex-row lg:-mx-10">
      <SubtaskPanel task={task} projectName={project?.name} projectId={task.projectId} stageName={stage?.name} />

      <div
        className="relative h-[65dvh] min-h-[380px] min-w-0 shrink-0 bg-canvas md:flex-1 md:shrink max-md:border-b max-md:border-line md:h-auto"
        onDragOver={(e) => e.dataTransfer.types.includes('Files') && e.preventDefault()}
        onDrop={(e) => {
          const files = [...e.dataTransfer.files];
          if (files.length) {
            e.preventDefault();
            void importFiles(files);
          }
        }}
      >
        {visible && visible.artifacts.length === 0 ? (
          <EmptyState
            className="px-4 pt-12 md:pt-[18vh]"
            icon={<Network size={20} />}
            title={t('Артефактов пока нет')}
            description={t('Сюда складываются документы и заметки по задаче: бриф, решения, ссылки, PDF и презентации. Их можно связывать между собой — получится карта знаний задачи.')}
            actions={
              <>
                <Button onPress={() => { setInitial(null); setNewOpen(true); }}><FilePlus size={14} /> {t('Создать артефакт')}</Button>
                <label className="flex h-10 cursor-pointer items-center gap-2 rounded-[var(--radius)] border border-line bg-card px-4 text-sm font-medium hover:bg-wash">
                  <Upload size={14} /> {t('Загрузить файл')}
                  <input
                    type="file"
                    multiple
                    hidden
                    onChange={(e) => {
                      const files = [...(e.target.files ?? [])];
                      e.target.value = '';
                      if (files.length) void importFiles(files);
                    }}
                  />
                </label>
              </>
            }
          />
        ) : visible ? (
          <ReactFlowProvider>
            <ArtifactGraph
              taskId={id}
              graph={visible}
              activeId={activeId}
              onOpen={setActive}
              onCreate={() => { setInitial(null); setNewOpen(true); }}
              onDelete={remove}
            />
          </ReactFlowProvider>
        ) : null}
      </div>

      {active && visible && (
        <ArtifactEditor
          key={active.id}
          taskId={id}
          artifact={active}
          graph={visible}
          onClose={() => setActive(null)}
          onOpen={setActive}
          onDelete={remove}
        />
      )}

      <NewArtifactModal
        isOpen={newOpen}
        onOpenChange={setNewOpen}
        existing={visible?.artifacts ?? []}
        initial={initial}
        onCreate={create}
      />
    </div>
  );
}

function SubtaskPanel({ task, projectName, projectId, stageName }: { task: TaskDetails; projectName?: string; projectId: string; stageName?: string }) {
  const qc = useQueryClient();
  const work = useWorkItems();
  const hidden = useHiddenIds();
  const { entry, isRunning, toggle } = useTimerContext();
  const [desc, setDesc] = useState(task.description);
  useEffect(() => setDesc(task.description), [task.description]);

  const subtasks = task.subtasks.filter((s) => !hidden.has(s.id));
  const running = entry?.taskId === task.id;

  const setDone = async (subtaskId: string, isDone: boolean) => {
    const key = keys.task(task.id);
    const prev = qc.getQueryData<TaskDetails>(key);
    if (prev) {
      const next = { ...prev, subtasks: prev.subtasks.map((s) => (s.id === subtaskId ? { ...s, isDone } : s)) };
      qc.setQueryData(key, { ...next, progress: taskProgress(next) });
    }
    try {
      await work.updateSubtask.mutateAsync({ id: subtaskId, isDone });
    } catch (e) {
      if (prev) qc.setQueryData(key, prev);
      toastError(e);
    }
  };

  return (
    <aside className="flex w-full shrink-0 flex-col gap-5 border-line bg-card px-4 py-5 max-md:border-b md:w-[340px] md:overflow-y-auto md:border-r md:px-5 md:py-6">
      <div className="flex flex-col gap-2">
        <div className="text-xs text-ink-3">
          <Link to={`/projects/${projectId}`} className="hover:text-ink-2">{projectName ?? t('Проект')}</Link>
          {stageName && <> / {stageName}</>}
        </div>
        <h1 className="text-xl leading-snug font-semibold tracking-tight">
          <InlineEdit value={task.title} onSave={(title) => work.updateTask.mutate({ id: task.id, title }, { onError: (e) => toastError(e) })} />
        </h1>
        <textarea
          value={desc}
          onChange={(e) => setDesc(e.target.value)}
          onBlur={() => desc !== task.description && work.updateTask.mutate({ id: task.id, description: desc }, { onError: (e) => toastError(e) })}
          placeholder={t('Добавить описание…')}
          rows={desc ? 3 : 1}
          maxLength={20000}
          className="w-full resize-none rounded-lg bg-transparent text-[13px] leading-relaxed text-ink-2 outline-none placeholder:text-ink-3 focus:bg-canvas focus:px-2 focus:py-1.5"
        />
      </div>

      <div className="flex flex-col gap-2 rounded-xl bg-canvas p-4">
        <div className="flex items-baseline justify-between">
          <span className="text-xs text-ink-2">{t('Прогресс')}</span>
          <span className="num text-sm font-medium">{task.progress}%</span>
        </div>
        <ProgressBar value={task.progress} width="100%" />
        <div className="flex items-baseline justify-between pt-1">
          <span className="text-xs text-ink-2">{t('Время по задаче')}</span>
          <span className={`num text-sm font-medium ${running ? 'text-timer' : ''}`}>
            {running && entry ? (
              <ElapsedClock startedAt={entry.startedAt} base={task.trackedSeconds - Math.max(0, (Date.now() - new Date(entry.startedAt).getTime()) / 1000)} />
            ) : (
              clock(task.trackedSeconds)
            )}
          </span>
        </div>
      </div>

      <div className="flex flex-col gap-0.5">
        <div className="mb-1 flex items-center justify-between">
          <span className="text-[13px] font-semibold">{t('Подзадачи')}</span>
          <span className="num text-xs text-ink-3">
            {subtasks.filter((s) => s.isDone).length}/{subtasks.length}
          </span>
        </div>
        {subtasks.map((s) => {
          const live = isRunning(s.id);
          return (
            <div key={s.id} className={`group flex items-center gap-2.5 rounded-lg px-2 py-1.5 md:py-2 ${live ? 'bg-timer-soft' : 'hover:bg-wash'}`}>
              <CheckBox checked={s.isDone} onChange={(v) => void setDone(s.id, v)} label={t('Выполнено')} size={16} />
              <span className={`min-w-0 flex-1 truncate text-[13px] ${s.isDone ? 'text-ink-3 line-through' : ''}`}>
                <InlineEdit value={s.title} onSave={(title) => work.updateSubtask.mutate({ id: s.id, title }, { onError: (e) => toastError(e) })} />
              </span>
              <span className={`num text-xs ${live ? 'font-medium text-timer' : 'text-ink-3'}`}>
                {live && entry ? <ElapsedClock startedAt={entry.startedAt} base={s.trackedSeconds - Math.max(0, (Date.now() - new Date(entry.startedAt).getTime()) / 1000)} /> : clock(s.trackedSeconds)}
              </span>
              <button
                type="button"
                aria-label={live ? t('Остановить таймер') : t('Запустить таймер')}
                onClick={() => void toggle(s.id)}
                className={`flex size-9 shrink-0 items-center justify-center rounded-full md:size-6 ${live ? 'bg-timer text-white' : 'border border-line text-ink-2 hover:border-ink hover:text-ink'}`}
              >
                {live ? <Square size={9} fill="currentColor" /> : <Play size={10} fill="currentColor" className="ml-px" />}
              </button>
              <button
                type="button"
                aria-label={t('Удалить подзадачу')}
                onClick={() =>
                  deleteWithUndo({
                    id: s.id,
                    title: t('Подзадача «{name}» удалена', { name: s.title }),
                    perform: () => work.deleteSubtask.mutateAsync(s.id),
                    onError: (e) => toastError(e),
                  })
                }
                className="hidden text-xs text-ink-3 group-hover:block hover:text-timer pointer-coarse:flex pointer-coarse:size-8 pointer-coarse:items-center pointer-coarse:justify-center"
              >
                ✕
              </button>
            </div>
          );
        })}
        <InlineAdd
          label={t('Подзадача')}
          placeholder={t('Что нужно сделать?')}
          onAdd={(title) => work.createSubtask.mutateAsync({ taskId: task.id, title }).catch((e) => toastError(e))}
        />
      </div>
    </aside>
  );
}
