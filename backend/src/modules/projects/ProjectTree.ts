import type { Project } from './ProjectRepository.js';
import type { Stage } from '../stages/StageRepository.js';
import type { Subtask, Task } from '../tasks/TaskRepository.js';

export interface TaskNode extends Task {
  progress: number; // 0..100
  trackedSeconds: number;
  subtasks: Subtask[];
}

export interface StageNode extends Stage {
  progress: number;
  trackedSeconds: number;
  tasks: TaskNode[];
}

export interface ProjectTreeDto extends Project {
  progress: number;
  trackedSeconds: number;
  stages: StageNode[];
}

/**
 * Pure aggregation of a project's hierarchy.
 * Progress:  subtask-based for a task (done/total), or the task's own flag when it has no subtasks;
 *            stage/project progress is the mean of their tasks' progress.
 * Time:      tracked on subtasks, summed up to task → stage → project.
 */
export class ProjectTree {
  static taskProgress(task: Pick<Task, 'isDone'>, subtasks: Pick<Subtask, 'isDone'>[]): number {
    if (subtasks.length === 0) return task.isDone ? 100 : 0;
    return Math.round((subtasks.filter((s) => s.isDone).length / subtasks.length) * 100);
  }

  static mean(values: number[]): number {
    return values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : 0;
  }

  static build(project: Project, stages: Stage[], tasks: Task[], subtasks: Subtask[]): ProjectTreeDto {
    const subsByTask = Map.groupBy(subtasks, (s) => s.taskId);
    const tasksByStage = Map.groupBy(tasks, (t) => t.stageId);

    const stageNodes: StageNode[] = stages.map((stage) => {
      const taskNodes: TaskNode[] = (tasksByStage.get(stage.id) ?? []).map((task) => {
        const subs = subsByTask.get(task.id) ?? [];
        return {
          ...task,
          subtasks: subs,
          progress: ProjectTree.taskProgress(task, subs),
          trackedSeconds: subs.reduce((sum, s) => sum + s.trackedSeconds, 0),
        };
      });
      return {
        ...stage,
        tasks: taskNodes,
        progress: ProjectTree.mean(taskNodes.map((t) => t.progress)),
        trackedSeconds: taskNodes.reduce((sum, t) => sum + t.trackedSeconds, 0),
      };
    });

    const allTasks = stageNodes.flatMap((s) => s.tasks);
    return {
      ...project,
      stages: stageNodes,
      progress: ProjectTree.mean(allTasks.map((t) => t.progress)),
      trackedSeconds: stageNodes.reduce((sum, s) => sum + s.trackedSeconds, 0),
    };
  }
}
