import { useQueryClient } from '@tanstack/react-query';
import { useWorkItems } from '../../api/hooks';
import { keys } from '../../api/keys';
import type { ProjectTree, StageNode, TaskNode } from '../../api/types';
import { toastError } from '../../lib/errors';
import { recompute } from '../../lib/progress';
import { t } from '../../i18n';

/** Moves `id` before `beforeId` (or to the end) and returns the new order. */
export function reorder<T extends { id: string }>(list: T[], item: T, beforeId: string | null): T[] {
  const rest = list.filter((x) => x.id !== item.id);
  const at = beforeId ? rest.findIndex((x) => x.id === beforeId) : -1;
  if (at < 0) rest.push(item);
  else rest.splice(at, 0, item);
  return rest;
}

/** Optimistic edits to the cached project tree with rollback on failure. */
export function useProjectMutations(projectId: string) {
  const qc = useQueryClient();
  const work = useWorkItems();
  const key = keys.project(projectId);

  const optimistic = async (change: (t: ProjectTree) => ProjectTree, request: () => Promise<unknown>, errorTitle: string) => {
    await qc.cancelQueries({ queryKey: key });
    const prev = qc.getQueryData<ProjectTree>(key);
    if (prev) qc.setQueryData(key, recompute(change(prev)));
    try {
      await request();
    } catch (e) {
      if (prev) qc.setQueryData(key, prev);
      toastError(e, errorTitle);
    }
  };

  const mapTasks = (t: ProjectTree, fn: (task: TaskNode) => TaskNode): ProjectTree => ({
    ...t,
    stages: t.stages.map((s) => ({ ...s, tasks: s.tasks.map(fn) })),
  });

  return {
    work,
    toggleSubtask: (taskId: string, subtaskId: string, isDone: boolean) =>
      optimistic(
        (t) =>
          mapTasks(t, (task) =>
            task.id === taskId ? { ...task, subtasks: task.subtasks.map((s) => (s.id === subtaskId ? { ...s, isDone } : s)) } : task,
          ),
        () => work.updateSubtask.mutateAsync({ id: subtaskId, isDone }),
        t('Не удалось отметить подзадачу'),
      ),
    toggleTask: (taskId: string, isDone: boolean) =>
      optimistic(
        (t) => mapTasks(t, (task) => (task.id === taskId ? { ...task, isDone } : task)),
        () => work.updateTask.mutateAsync({ id: taskId, isDone }),
        t('Не удалось отметить задачу'),
      ),

    /** Drop a task before another task (possibly in another stage) or at the end of a stage. */
    moveTask: (task: TaskNode, toStage: StageNode, beforeId: string | null) => {
      const ordered = reorder(toStage.tasks, task, beforeId);
      const changed = ordered
        .map((t, i) => ({ t, i }))
        .filter(({ t, i }) => t.id === task.id || t.position !== i);
      return optimistic(
        (tree) => ({
          ...tree,
          stages: tree.stages.map((s) =>
            s.id === toStage.id
              ? { ...s, tasks: ordered.map((t, i) => ({ ...t, stageId: s.id, position: i })) }
              : { ...s, tasks: s.tasks.filter((t) => t.id !== task.id) },
          ),
        }),
        () =>
          Promise.all(
            changed.map(({ t, i }) =>
              work.updateTask.mutateAsync({ id: t.id, position: i, ...(t.id === task.id && task.stageId !== toStage.id ? { stageId: toStage.id } : {}) }),
            ),
          ),
        t('Не удалось переместить задачу'),
      );
    },

    moveSubtask: (task: TaskNode, subtaskId: string, beforeId: string | null) => {
      const item = task.subtasks.find((s) => s.id === subtaskId);
      if (!item || item.id === beforeId) return Promise.resolve();
      const ordered = reorder(task.subtasks, item, beforeId);
      const changed = ordered.map((s, i) => ({ s, i })).filter(({ s, i }) => s.position !== i);
      return optimistic(
        (tree) => mapTasks(tree, (t) => (t.id === task.id ? { ...t, subtasks: ordered.map((s, i) => ({ ...s, position: i })) } : t)),
        () => Promise.all(changed.map(({ s, i }) => work.updateSubtask.mutateAsync({ id: s.id, position: i }))),
        t('Не удалось изменить порядок'),
      );
    },

    moveStage: (stages: StageNode[], stage: StageNode, beforeId: string | null) => {
      const ordered = reorder(stages, stage, beforeId);
      const changed = ordered.map((s, i) => ({ s, i })).filter(({ s, i }) => s.position !== i);
      return optimistic(
        (tree) => ({ ...tree, stages: ordered.map((s, i) => ({ ...s, position: i })) }),
        () => Promise.all(changed.map(({ s, i }) => work.updateStage.mutateAsync({ id: s.id, position: i }))),
        t('Не удалось изменить порядок'),
      );
    },
  };
}
