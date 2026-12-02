import { z } from 'zod';
import { BaseController } from '../../core/http/BaseController.js';
import type { WorkItemService } from './WorkItemService.js';

const Name = z.string().trim().min(1).max(300);
const Position = z.number().int().min(0).max(1_000_000);
const Uuid = z.uuid();

const StageCreate = z.object({ name: Name });
const StagePatch = z.object({ name: Name, position: Position }).partial();
const TaskCreate = z.object({ title: Name, description: z.string().max(20000).default('') });
const TaskPatch = z
  .object({ title: Name, description: z.string().max(20000), isDone: z.boolean(), position: Position, stageId: Uuid })
  .partial();
const SubtaskCreate = z.object({ title: Name });
const SubtaskPatch = z.object({ title: Name, isDone: z.boolean(), position: Position, taskId: Uuid }).partial();

/**
 * Routes for the work hierarchy, mounted at /api:
 *   POST   /projects/:id/stages     PATCH|DELETE /stages/:id
 *   POST   /stages/:id/tasks        GET|PATCH|DELETE /tasks/:id
 *   POST   /tasks/:id/subtasks      PATCH|DELETE /subtasks/:id
 */
export class WorkItemController extends BaseController {
  constructor(private readonly service: WorkItemService) {
    super();
  }

  protected registerRoutes(): void {
    const r = this.router;

    r.post(
      '/projects/:id/stages',
      this.handle(async (req, res) => {
        res.status(201);
        return this.service.createStage(this.userId(req), this.param(req, 'id'), this.parse(StageCreate, req.body).name);
      }),
    );
    r.patch(
      '/stages/:id',
      this.handle((req) => this.service.updateStage(this.userId(req), this.param(req, 'id'), this.parse(StagePatch, req.body))),
    );
    r.delete('/stages/:id', this.handle((req) => this.service.deleteStage(this.userId(req), this.param(req, 'id'))));

    r.post(
      '/stages/:id/tasks',
      this.handle(async (req, res) => {
        res.status(201);
        return this.service.createTask(this.userId(req), this.param(req, 'id'), this.parse(TaskCreate, req.body));
      }),
    );
    r.get('/tasks/:id', this.handle((req) => this.service.getTask(this.userId(req), this.param(req, 'id'))));
    r.patch(
      '/tasks/:id',
      this.handle((req) => this.service.updateTask(this.userId(req), this.param(req, 'id'), this.parse(TaskPatch, req.body))),
    );
    r.delete('/tasks/:id', this.handle((req) => this.service.deleteTask(this.userId(req), this.param(req, 'id'))));

    r.post(
      '/tasks/:id/subtasks',
      this.handle(async (req, res) => {
        res.status(201);
        return this.service.createSubtask(this.userId(req), this.param(req, 'id'), this.parse(SubtaskCreate, req.body).title);
      }),
    );
    r.patch(
      '/subtasks/:id',
      this.handle((req) =>
        this.service.updateSubtask(this.userId(req), this.param(req, 'id'), this.parse(SubtaskPatch, req.body)),
      ),
    );
    r.delete('/subtasks/:id', this.handle((req) => this.service.deleteSubtask(this.userId(req), this.param(req, 'id'))));
  }
}
