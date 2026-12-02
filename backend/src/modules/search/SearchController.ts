import { z } from 'zod';
import { BaseController } from '../../core/http/BaseController.js';
import type { SearchRepository } from './SearchRepository.js';

const QuerySchema = z.object({ q: z.string().trim().max(200).default('') });

/** GET /api/search?q= — powers the ⌘K quick switcher. */
export class SearchController extends BaseController {
  constructor(private readonly search: SearchRepository) {
    super();
  }

  protected registerRoutes(): void {
    this.router.get(
      '/',
      this.handle(async (req) => {
        const { q } = this.parse(QuerySchema, req.query);
        const userId = this.userId(req);
        const [subtasks, projects, artifacts] = await Promise.all([
          this.search.subtasks(userId, q, 8),
          q ? this.search.projects(userId, q, 4) : Promise.resolve([]),
          q ? this.search.artifacts(userId, q, 4) : Promise.resolve([]),
        ]);
        return { subtasks, projects, artifacts };
      }),
    );
  }
}
