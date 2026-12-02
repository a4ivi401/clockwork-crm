import { LOCALES } from '../../core/i18n/Locale.js';
import { z } from 'zod';
import { BaseController } from '../../core/http/BaseController.js';
import { contentDisposition } from '../../core/http/contentDisposition.js';
import type { ExportService } from './ExportService.js';

const IsoDate = z.iso.date();
const ExportSchema = z.object({
  projectId: z.uuid(),
  from: IsoDate,
  to: IsoDate,
  detail: z.enum(['task', 'subtask']).default('task'),
  language: z.enum(LOCALES).default('uk'),
  reportNumber: z.number().int().positive().max(1_000_000).optional(),
  executor: z.string().max(300).optional(),
  client: z.string().max(300).optional(),
  hourlyRate: z.number().min(0).max(100000).optional(),
  exchangeRate: z.number().positive().max(10000).nullable().optional(),
  paymentDetails: z.string().max(2000).optional(),
});

/** Mounted at /api. */
export class ExportController extends BaseController {
  constructor(private readonly service: ExportService) {
    super();
  }

  protected registerRoutes(): void {
    const r = this.router;

    r.get(
      '/exchange-rate',
      this.handle(async (req) => {
        const { date } = this.parse(z.object({ date: IsoDate }), req.query);
        return { date, currency: 'USD', rate: await this.service.exchangeRate(date) };
      }),
    );

    r.get(
      '/exports/defaults',
      this.handle((req) => {
        const { projectId } = this.parse(z.object({ projectId: z.uuid() }), req.query);
        return this.service.defaults(this.userId(req), projectId);
      }),
    );

    r.post(
      '/exports/preview',
      this.handle((req) => this.service.preview(this.userId(req), this.parse(ExportSchema, req.body))),
    );

    r.get(
      '/exports',
      this.handle((req) => {
        const { projectId } = this.parse(z.object({ projectId: z.uuid().optional() }), req.query);
        return this.service.list(this.userId(req), projectId);
      }),
    );

    r.post(
      '/exports',
      this.handle(async (req, res) => {
        res.status(201);
        return this.service.create(this.userId(req), this.parse(ExportSchema, req.body));
      }),
    );

    r.get('/exports/:id', this.handle((req) => this.service.get(this.userId(req), this.param(req, 'id'))));

    r.get(
      '/exports/:id/download',
      this.handle(async (req, res) => {
        const file = await this.service.file(this.userId(req), this.param(req, 'id'));
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', contentDisposition(file.name));
        res.send(file.data);
      }),
    );

    r.delete('/exports/:id', this.handle((req) => this.service.delete(this.userId(req), this.param(req, 'id'))));
  }
}
