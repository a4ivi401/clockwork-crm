import type { AccessGuard } from '../../core/db/AccessGuard.js';
import { ValidationError } from '../../core/errors/AppError.js';
import type { ProjectRepository } from '../projects/ProjectRepository.js';
import { ProjectTree } from '../projects/ProjectTree.js';
import type { Stage, StageRepository } from '../stages/StageRepository.js';
import type { Subtask, Task, TaskRepository } from './TaskRepository.js';

export interface TaskDetails extends Task {
  projectId: string;
  progress: number;
  trackedSeconds: number;
  subtasks: Subtask[];
}

/** Use-cases for the Stage → Task → Subtask hierarchy. Every method enforces ownership. */
export class WorkItemService {
  constructor(
    private readonly stages: StageRepository,
    private readonly tasks: TaskRepository,
    private readonly projects: ProjectRepository,
    private readonly guard: AccessGuard,
  ) {}

  // ---- stages ----

  async createStage(userId: string, projectId: string, name: string): Promise<Stage> {
    await this.guard.assert('project', projectId, userId);
    const stage = await this.stages.create(projectId, name);
    await this.projects.touch(projectId);
    return stage;
  }

  async updateStage(userId: string, id: string, patch: { name?: string; position?: number }): Promise<Stage> {
    await this.guard.assert('stage', id, userId);
    return (await this.stages.update(id, patch))!;
  }

  async deleteStage(userId: string, id: string): Promise<void> {
    await this.guard.assert('stage', id, userId);
    await this.stages.delete(id);
  }

  // ---- tasks ----

  async createTask(userId: string, stageId: string, input: { title: string; description: string }): Promise<Task> {
    await this.guard.assert('stage', stageId, userId);
    return this.tasks.create(stageId, input);
  }

  async getTask(userId: string, id: string): Promise<TaskDetails> {
    await this.guard.assert('task', id, userId);
    const [task, subtasks, projectId] = await Promise.all([
      this.tasks.findById(id),
      this.tasks.listSubtasks(id),
      this.tasks.projectIdOf(id),
    ]);
    return {
      ...task!,
      projectId,
      subtasks,
      progress: ProjectTree.taskProgress(task!, subtasks),
      trackedSeconds: subtasks.reduce((s, x) => s + x.trackedSeconds, 0),
    };
  }

  async updateTask(
    userId: string,
    id: string,
    patch: Partial<Pick<Task, 'title' | 'description' | 'isDone' | 'position' | 'stageId'>>,
  ): Promise<TaskDetails> {
    await this.guard.assert('task', id, userId);
    if (patch.stageId) await this.assertSameProject(id, patch.stageId);
    await this.tasks.update(id, patch);
    return this.getTask(userId, id);
  }

  async deleteTask(userId: string, id: string): Promise<void> {
    await this.guard.assert('task', id, userId);
    await this.tasks.delete(id);
  }

  // ---- subtasks ----

  async createSubtask(userId: string, taskId: string, title: string): Promise<Subtask> {
    await this.guard.assert('task', taskId, userId);
    return this.tasks.createSubtask(taskId, title);
  }

  async updateSubtask(
    userId: string,
    id: string,
    patch: Partial<Pick<Subtask, 'title' | 'isDone' | 'position' | 'taskId'>>,
  ): Promise<Subtask> {
    await this.guard.assert('subtask', id, userId);
    if (patch.taskId) {
      await this.guard.assert('task', patch.taskId, userId);
      await this.assertSameProjectTask(id, patch.taskId);
    }
    return (await this.tasks.updateSubtask(id, patch))!;
  }

  async deleteSubtask(userId: string, id: string): Promise<void> {
    await this.guard.assert('subtask', id, userId);
    await this.tasks.deleteSubtask(id);
  }

  /** Subtasks carry tracked time, so moving one to another project would rewrite both projects' reports. */
  private async assertSameProjectTask(subtaskId: string, targetTaskId: string): Promise<void> {
    const subtask = (await this.tasks.findSubtask(subtaskId))!;
    const [from, to] = await Promise.all([this.tasks.projectIdOf(subtask.taskId), this.tasks.projectIdOf(targetTaskId)]);
    if (from !== to) throw new ValidationError('subtask.moveOtherProject');
  }

  /** Tasks may move between stages, but only within their own project. */
  private async assertSameProject(taskId: string, targetStageId: string): Promise<void> {
    const [stage, projectId] = await Promise.all([this.stages.findById(targetStageId), this.tasks.projectIdOf(taskId)]);
    if (!stage || stage.projectId !== projectId) {
      throw new ValidationError('task.moveOtherProject');
    }
  }
}
