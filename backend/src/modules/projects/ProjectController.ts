import { z } from 'zod';
import { BaseController } from '../../core/http/BaseController.js';
import type { ProjectService } from './ProjectService.js';

// No .default() on the shared fields: zod 4 applies defaults even inside .partial(), which would reset
// untouched columns on PATCH.
const ProjectFields = z.object({
  name: z.string().trim().min(1).max(200),
  clientName: z.string().trim().max(200),
  description: z.string().max(5000),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  hourlyRate: z.number().min(0).max(100000).nullable(),
});
const ProjectSchema = ProjectFields.extend({
  clientName: ProjectFields.shape.clientName.default(''),
  description: ProjectFields.shape.description.default(''),
  color: ProjectFields.shape.color.default('#6366f1'),
  hourlyRate: ProjectFields.shape.hourlyRate.default(null),
});
const ProjectPatch = ProjectFields.partial();

export class ProjectController extends BaseController {
  constructor(private readonly service: ProjectService) {
    super();
  }

  protected registerRoutes(): void {
    this.router.get('/', this.handle((req) => this.service.list(this.userId(req))));

    this.router.post(
      '/',
      this.handle(async (req, res) => {
        const project = await this.service.create(this.userId(req), this.parse(ProjectSchema, req.body), this.locale(req));
        res.status(201);
        return project;
      }),
    );

    this.router.get('/:id', this.handle((req) => this.service.tree(this.userId(req), this.param(req, 'id'))));

    this.router.patch(
      '/:id',
      this.handle((req) =>
        this.service.update(this.userId(req), this.param(req, 'id'), this.parse(ProjectPatch, req.body)),
      ),
    );

    this.router.delete('/:id', this.handle((req) => this.service.delete(this.userId(req), this.param(req, 'id'))));
  }
}
