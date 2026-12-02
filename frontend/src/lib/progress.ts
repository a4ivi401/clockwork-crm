import type { ProjectTree, StageNode, TaskNode } from '../api/types';

// Client copy of backend ProjectTree rules, used for optimistic updates.
export function taskProgress(t: Pick<TaskNode, 'subtasks' | 'isDone'>): number {
  if (t.subtasks.length === 0) return t.isDone ? 100 : 0;
  return Math.round((t.subtasks.filter((s) => s.isDone).length / t.subtasks.length) * 100);
}

const mean = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : 0);

/** Recomputes progress for every level after a local change. */
export function recompute(tree: ProjectTree): ProjectTree {
  const stages: StageNode[] = tree.stages.map((s) => {
    const tasks = s.tasks.map((t) => ({ ...t, progress: taskProgress(t) }));
    return { ...s, tasks, progress: mean(tasks.map((t) => t.progress)) };
  });
  return { ...tree, stages, progress: mean(stages.flatMap((s) => s.tasks.map((t) => t.progress))) };
}
