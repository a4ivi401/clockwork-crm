import { z } from 'zod';
import { BaseController } from '../../core/http/BaseController.js';
import { contentDisposition } from '../../core/http/contentDisposition.js';
import type { ArtifactService } from './ArtifactService.js';

const Coord = z.number().finite().min(-1e6).max(1e6);
// No .default() here: zod 4 applies defaults even inside .partial(), which would wipe fields on PATCH.
const ArtifactFields = z.object({
  title: z.string().trim().min(1).max(300),
  kind: z.enum(['doc', 'note', 'link', 'other']),
  content: z.string().max(1_000_000),
  posX: Coord,
  posY: Coord,
});
const ArtifactCreate = ArtifactFields.extend({
  kind: ArtifactFields.shape.kind.default('note'),
  content: ArtifactFields.shape.content.default(''),
  posX: Coord.default(0),
  posY: Coord.default(0),
});
const ArtifactPatch = ArtifactFields.partial();
const LinkSchema = z.object({ sourceId: z.uuid(), targetId: z.uuid(), label: z.string().max(200).default('') });

/** Mounted at /api. */
export class ArtifactController extends BaseController {
  constructor(private readonly service: ArtifactService) {
    super();
  }

  protected registerRoutes(): void {
    const r = this.router;
    r.get('/tasks/:id/graph', this.handle((req) => this.service.graph(this.userId(req), this.param(req, 'id'))));
    r.post(
      '/tasks/:id/artifacts',
      this.handle(async (req, res) => {
        res.status(201);
        return this.service.create(this.userId(req), this.param(req, 'id'), this.parse(ArtifactCreate, req.body));
      }),
    );
    r.post(
      '/tasks/:id/artifact-links',
      this.handle(async (req, res) => {
        const { sourceId, targetId, label } = this.parse(LinkSchema, req.body);
        res.status(201);
        return this.service.link(this.userId(req), this.param(req, 'id'), sourceId, targetId, label);
      }),
    );
    r.delete('/artifact-links/:id', this.handle((req) => this.service.unlink(this.userId(req), this.param(req, 'id'))));

    r.get('/artifacts/:id', this.handle((req) => this.service.get(this.userId(req), this.param(req, 'id'))));
    r.patch(
      '/artifacts/:id',
      this.handle((req) =>
        this.service.update(this.userId(req), this.param(req, 'id'), this.parse(ArtifactPatch, req.body)),
      ),
    );
    r.delete('/artifacts/:id', this.handle((req) => this.service.delete(this.userId(req), this.param(req, 'id'))));

    r.get(
      '/artifacts/:id/download',
      this.handle(async (req, res) => {
        const artifact = await this.service.get(this.userId(req), this.param(req, 'id'));
        res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
        res.setHeader('Content-Disposition', contentDisposition(`${artifact.title}.md`));
        res.send(artifact.content);
      }),
    );
  }
}
