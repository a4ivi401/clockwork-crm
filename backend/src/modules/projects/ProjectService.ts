import type { AccessGuard } from '../../core/db/AccessGuard.js';
import { NotFoundError } from '../../core/errors/AppError.js';
import { DEFAULT_LOCALE, type Locale } from '../../core/i18n/Locale.js';
import { translate } from '../../core/i18n/messages.js';
import type { StageRepository } from '../stages/StageRepository.js';
import type { TaskRepository } from '../tasks/TaskRepository.js';
import type { ProjectInput, ProjectRepository, ProjectSummary, Project } from './ProjectRepository.js';
import { ProjectTree, type ProjectTreeDto } from './ProjectTree.js';

export class ProjectService {
  constructor(
    private readonly projects: ProjectRepository,
    private readonly stages: StageRepository,
    private readonly tasks: TaskRepository,
    private readonly guard: AccessGuard,
  ) {}

  list(userId: string): Promise<ProjectSummary[]> {
    return this.projects.listSummaries(userId);
  }

  async create(userId: string, input: ProjectInput, locale: Locale = DEFAULT_LOCALE): Promise<Project> {
    const project = await this.projects.create(userId, input);
    // Every project starts with one stage so tasks can be added right away.
    await this.stages.create(project.id, translate('project.defaultStage', locale));
    return project;
  }

  async tree(userId: string, projectId: string): Promise<ProjectTreeDto> {
    await this.guard.assert('project', projectId, userId);
    const [project, stages, tasks, subtasks] = await Promise.all([
      this.projects.findById(projectId),
      this.stages.listByProject(projectId),
      this.tasks.listByProject(projectId),
      this.tasks.listSubtasksByProject(projectId),
    ]);
    if (!project) throw new NotFoundError('notFound.project');
    return ProjectTree.build(project, stages, tasks, subtasks);
  }

  async update(userId: string, projectId: string, patch: Partial<ProjectInput>): Promise<Project> {
    await this.guard.assert('project', projectId, userId);
    return (await this.projects.update(projectId, patch))!;
  }

  async delete(userId: string, projectId: string): Promise<void> {
    await this.guard.assert('project', projectId, userId);
    await this.projects.delete(projectId);
  }
}
