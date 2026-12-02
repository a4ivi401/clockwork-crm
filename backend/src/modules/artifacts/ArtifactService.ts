import type { AccessGuard } from '../../core/db/AccessGuard.js';
import { ValidationError } from '../../core/errors/AppError.js';
import type { Artifact, ArtifactInput, ArtifactLink, ArtifactRepository } from './ArtifactRepository.js';

export interface ArtifactGraph {
  artifacts: Artifact[];
  links: ArtifactLink[];
}

export class ArtifactService {
  constructor(
    private readonly artifacts: ArtifactRepository,
    private readonly guard: AccessGuard,
  ) {}

  async graph(userId: string, taskId: string): Promise<ArtifactGraph> {
    await this.guard.assert('task', taskId, userId);
    const [artifacts, links] = await Promise.all([this.artifacts.listByTask(taskId), this.artifacts.listLinks(taskId)]);
    return { artifacts, links };
  }

  async create(userId: string, taskId: string, input: ArtifactInput): Promise<Artifact> {
    await this.guard.assert('task', taskId, userId);
    return this.artifacts.create(taskId, input);
  }

  async get(userId: string, id: string): Promise<Artifact> {
    await this.guard.assert('artifact', id, userId);
    return (await this.artifacts.findById(id))!;
  }

  async update(userId: string, id: string, patch: Partial<ArtifactInput>): Promise<Artifact> {
    await this.guard.assert('artifact', id, userId);
    return (await this.artifacts.update(id, patch))!;
  }

  async delete(userId: string, id: string): Promise<void> {
    await this.guard.assert('artifact', id, userId);
    await this.artifacts.delete(id);
  }

  async link(userId: string, taskId: string, sourceId: string, targetId: string, label: string): Promise<ArtifactLink> {
    await this.guard.assert('task', taskId, userId);
    if (sourceId === targetId) throw new ValidationError('artifact.selfLink');
    const [source, target] = await Promise.all([this.artifacts.findById(sourceId), this.artifacts.findById(targetId)]);
    if (source?.taskId !== taskId || target?.taskId !== taskId) {
      throw new ValidationError('artifact.crossTaskLink');
    }
    return this.artifacts.createLink(taskId, sourceId, targetId, label);
  }

  async unlink(userId: string, linkId: string): Promise<void> {
    await this.guard.assert('artifactLink', linkId, userId);
    await this.artifacts.deleteLink(linkId);
  }
}
