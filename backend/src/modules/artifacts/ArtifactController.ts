import { z } from 'zod';
import { BaseController } from '../../core/http/BaseController.js';
import { contentDisposition } from '../../core/http/contentDisposition.js';
import { NotFoundError, ValidationError } from '../../core/errors/AppError.js';
import type { AuthedRequest } from '../../core/http/BaseController.js';
import type { ArtifactFileStore, StoredFile } from './ArtifactFileStore.js';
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
// Multipart fields arrive as strings.
const UploadFields = z.object({
  title: ArtifactFields.shape.title.optional(),
  kind: ArtifactFields.shape.kind.default('doc'),
  content: ArtifactFields.shape.content.default(''),
  posX: z.coerce.number().pipe(Coord).default(0),
  posY: z.coerce.number().pipe(Coord).default(0),
});
const LinkSchema = z.object({ sourceId: z.uuid(), targetId: z.uuid(), label: z.string().max(200).default('') });

/** Mounted at /api. */
export class ArtifactController extends BaseController {
  constructor(
    private readonly service: ArtifactService,
    private readonly files: ArtifactFileStore,
  ) {
    super();
  }

  private uploaded(req: AuthedRequest): StoredFile {
    if (!req.file) throw new ValidationError('validation.noFile');
    return this.files.describe(req.file);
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
      '/tasks/:id/artifacts/file',
      this.files.upload.single('file'),
      this.handle(async (req, res) => {
        const file = this.uploaded(req);
        let fields: z.infer<typeof UploadFields>;
        try {
          fields = this.parse(UploadFields, req.body ?? {});
        } catch (e) {
          await this.files.remove(file.path);
          throw e;
        }
        const title = fields.title ?? (file.name.replace(/\.[^.]+$/, '').trim() || file.name).slice(0, 300);
        res.status(201);
        return this.service.createWithFile(this.userId(req), this.param(req, 'id'), { ...fields, title }, file);
      }),
    );
    r.put(
      '/artifacts/:id/file',
      this.files.upload.single('file'),
      this.handle((req) => this.service.replaceFile(this.userId(req), this.param(req, 'id'), this.uploaded(req))),
    );
    r.get(
      '/artifacts/:id/file',
      this.handle(async (req, res) => {
        const f = await this.service.file(this.userId(req), this.param(req, 'id'), req.query.download !== undefined);
        res.setHeader('Content-Type', f.mime === 'text/plain' ? 'text/plain; charset=utf-8' : f.mime);
        res.setHeader('Content-Disposition', contentDisposition(f.name, f.inline ? 'inline' : 'attachment'));
        res.setHeader('Cache-Control', 'private, no-cache');
        await new Promise<void>((resolve, reject) =>
          res.sendFile(f.absolutePath, (err) => {
            if (!err) return resolve();
            reject((err as NodeJS.ErrnoException).code === 'ENOENT' && !res.headersSent ? new NotFoundError('notFound.artifactFile') : err);
          }),
        );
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
