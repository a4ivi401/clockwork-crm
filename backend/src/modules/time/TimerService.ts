import type { AccessGuard } from '../../core/db/AccessGuard.js';
import type { Database } from '../../core/db/Database.js';
import { ConflictError, ValidationError } from '../../core/errors/AppError.js';
import type { TimeEntry, TimeEntryFilter, TimeEntryRepository, TimeEntrySummary } from './TimeEntryRepository.js';

export interface ManualEntryInput {
  subtaskId: string;
  startedAt: Date;
  endedAt: Date;
  note: string;
}

/**
 * Time tracking use-cases. A user has at most one running timer (enforced by a partial unique index);
 * starting a timer closes the previous one, so switching subtasks never loses time.
 */
export class TimerService {
  constructor(
    private readonly db: Database,
    private readonly entries: TimeEntryRepository,
    private readonly guard: AccessGuard,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  current(userId: string): Promise<TimeEntry | null> {
    return this.entries.findRunning(userId);
  }

  async start(userId: string, subtaskId: string, note = ''): Promise<TimeEntry> {
    const { started } = await this.startWithPrev(userId, subtaskId, note);
    return started;
  }

  /** Atomically stops the previous running timer (if any) and starts a new one. */
  async startWithPrev(
    userId: string,
    subtaskId: string,
    note = '',
  ): Promise<{ started: TimeEntry; stopped: TimeEntry | null }> {
    await this.guard.assert('subtask', subtaskId, userId);
    const now = this.clock();
    const { startedId, stoppedId } = await this.db.transaction(async (tx) => {
      const prevId = await this.entries.stopRunning(tx, userId, now);
      const nextId = await this.entries.insert(tx, { userId, subtaskId, startedAt: now, endedAt: null, note });
      return { startedId: nextId, stoppedId: prevId };
    });
    const [started, stopped] = await Promise.all([
      this.entries.findById(startedId),
      stoppedId ? this.entries.findById(stoppedId) : Promise.resolve(null),
    ]);
    return { started: started!, stopped };
  }

  async stop(userId: string): Promise<TimeEntry | null> {
    const id = await this.db.transaction((tx) => this.entries.stopRunning(tx, userId, this.clock()));
    return id ? this.entries.findById(id) : null;
  }

  list(userId: string, filter: TimeEntryFilter): Promise<TimeEntry[]> {
    return this.entries.list(userId, filter);
  }

  summarize(userId: string, filter: Omit<TimeEntryFilter, 'limit'>): Promise<TimeEntrySummary> {
    return this.entries.summarize(userId, filter);
  }

  findOverlappingIds(userId: string, startedAt: Date, endedAt: Date, excludeId: string): Promise<string[]> {
    return this.entries.findOverlappingIds(userId, startedAt, endedAt, excludeId);
  }

  async addManual(userId: string, input: ManualEntryInput): Promise<TimeEntry> {
    await this.guard.assert('subtask', input.subtaskId, userId);
    this.assertRange(input.startedAt, input.endedAt);
    const id = await this.db.transaction((tx) => this.entries.insert(tx, { userId, ...input }));
    return (await this.entries.findById(id))!;
  }

  async update(
    userId: string,
    id: string,
    patch: Partial<{ subtaskId: string; startedAt: Date; endedAt: Date | null; note: string }>,
  ): Promise<TimeEntry> {
    await this.guard.assert('timeEntry', id, userId);
    if (patch.subtaskId) await this.guard.assert('subtask', patch.subtaskId, userId);
    const existing = (await this.entries.findById(id))!;
    const startedAt = patch.startedAt ?? existing.startedAt;
    // endedAt: null resumes a stopped entry (used to undo a timer switch); only one may run at a time.
    if (patch.endedAt === null && existing.endedAt !== null) {
      const running = await this.entries.findRunning(userId);
      if (running) throw new ConflictError('timer.alreadyRunning');
    }
    const endedAt = patch.endedAt === undefined ? existing.endedAt : patch.endedAt;
    if (endedAt) this.assertRange(startedAt, endedAt);
    else if (startedAt > this.clock()) throw new ValidationError('time.startInFuture');
    await this.entries.update(id, patch);
    return (await this.entries.findById(id))!;
  }

  async delete(userId: string, id: string): Promise<void> {
    await this.guard.assert('timeEntry', id, userId);
    await this.entries.delete(id);
  }

  private assertRange(start: Date, end: Date): void {
    if (end <= start) throw new ValidationError('time.endBeforeStart');
    if (end.getTime() - start.getTime() > 24 * 3600 * 1000) {
      throw new ValidationError('time.tooLong');
    }
    if (end > this.clock()) throw new ValidationError('time.endInFuture');
  }
}
