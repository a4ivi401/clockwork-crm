import { z } from 'zod';
import { BaseController } from '../../core/http/BaseController.js';
import type { TimerService } from './TimerService.js';

const Uuid = z.uuid();
const DateTime = z.coerce.date();
const StartSchema = z.object({ subtaskId: Uuid, note: z.string().max(1000).default('') });
const ManualSchema = z.object({
  subtaskId: Uuid,
  startedAt: DateTime,
  endedAt: DateTime,
  note: z.string().max(1000).default(''),
});
const PatchSchema = z
  .object({ subtaskId: Uuid, startedAt: DateTime, endedAt: DateTime.nullable(), note: z.string().max(1000) })
  .partial();
const FilterSchema = z.object({
  projectId: Uuid.optional(),
  taskId: Uuid.optional(),
  from: DateTime.optional(),
  to: DateTime.optional(),
});

/** Mounted at /api: /timer, /time-entries */
export class TimeController extends BaseController {
  constructor(private readonly timer: TimerService) {
    super();
  }

  protected registerRoutes(): void {
    const r = this.router;
    // `null` (not 204) so the client can distinguish "no timer" from an error.
    r.get('/timer', this.handle(async (req) => (await this.timer.current(this.userId(req))) ?? null));
    r.post(
      '/timer/start',
      this.handle((req) => {
        const { subtaskId, note } = this.parse(StartSchema, req.body);
        return this.timer.start(this.userId(req), subtaskId, note);
      }),
    );
    r.post('/timer/stop', this.handle(async (req) => (await this.timer.stop(this.userId(req))) ?? null));

    r.get(
      '/time-entries',
      this.handle((req) => this.timer.list(this.userId(req), this.parse(FilterSchema, req.query))),
    );
    r.post(
      '/time-entries',
      this.handle(async (req, res) => {
        res.status(201);
        return this.timer.addManual(this.userId(req), this.parse(ManualSchema, req.body));
      }),
    );
    r.patch(
      '/time-entries/:id',
      this.handle((req) => this.timer.update(this.userId(req), this.param(req, 'id'), this.parse(PatchSchema, req.body))),
    );
    r.delete('/time-entries/:id', this.handle((req) => this.timer.delete(this.userId(req), this.param(req, 'id'))));
  }
}
