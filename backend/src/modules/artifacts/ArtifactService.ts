import type { AccessGuard } from '../../core/db/AccessGuard.js';
import { NotFoundError, ValidationError } from '../../core/errors/AppError.js';
import type { ArtifactFileStore, StoredFile } from './ArtifactFileStore.js';
import type { Artifact, ArtifactInput, ArtifactLink, ArtifactRepository } from './ArtifactRepository.js';

/** Where to stream an artifact's file from and how to present it. */
export interface ArtifactFileDownload {
  absolutePath: string;
  name: string;
  mime: string;
  inline: boolean;
}

export interface ArtifactGraph {
  artifacts: Artifact[];
  links: ArtifactLink[];
}

export class ArtifactService {
  constructor(
    private readonly artifacts: ArtifactRepository,
    private readonly guard: AccessGuard,
    private readonly files: ArtifactFileStore,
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

  /** Creates an artifact around a file multer has already written; the file is removed if anything fails. */
  async createWithFile(userId: string, taskId: string, input: ArtifactInput, file: StoredFile): Promise<Artifact> {
    try {
      await this.guard.assert('task', taskId, userId);
      return await this.artifacts.create(taskId, input, file);
    } catch (e) {
      await this.files.remove(file.path);
      throw e;
    }
  }

  async replaceFile(userId: string, id: string, file: StoredFile): Promise<Artifact> {
    let previous: string | null;
    let artifact: Artifact | null;
    try {
      await this.guard.assert('artifact', id, userId);
      previous = await this.artifacts.filePath(id);
      artifact = await this.artifacts.setFile(id, file);
    } catch (e) {
      await this.files.remove(file.path);
      throw e;
    }
    await this.files.remove(previous);
    return artifact!;
  }

  async file(userId: string, id: string, download: boolean): Promise<ArtifactFileDownload> {
    await this.guard.assert('artifact', id, userId);
    const [artifact, relative] = await Promise.all([this.artifacts.findById(id), this.artifacts.filePath(id)]);
    if (!artifact?.file || !relative) throw new NotFoundError('notFound.artifactFile');
    const inline = !download && this.files.canInline(artifact.file.mime);
    return {
      absolutePath: this.files.absolute(relative),
      name: artifact.file.name,
      // Non-previewable types are sent as opaque bytes so nothing uploaded can run on our origin.
      mime: inline ? artifact.file.mime : 'application/octet-stream',
      inline,
    };
  }

  /** Removes files that no artifact references any more (see ArtifactFileStore.sweep). */
  async sweepOrphanFiles(): Promise<number> {
    return this.files.sweep(await this.artifacts.allFilePaths());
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
    const filePath = await this.artifacts.filePath(id);
    await this.artifacts.delete(id);
    await this.files.remove(filePath);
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
