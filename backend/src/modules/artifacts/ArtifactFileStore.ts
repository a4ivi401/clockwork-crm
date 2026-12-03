import { mkdir, readdir, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import multer from 'multer';

/** What the API knows about an uploaded file; `path` is relative to UPLOAD_DIR and never sent to clients. */
export interface StoredFile {
  path: string;
  name: string;
  mime: string;
  size: number;
}

const SUBDIR = 'artifacts';

/** Types a browser may render in place. Everything else is served as an opaque download (no HTML/SVG on our origin). */
const INLINE_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'image/avif',
  'video/mp4',
  'video/webm',
  'audio/mpeg',
  'audio/mp4',
  'audio/ogg',
  'audio/wav',
  'audio/webm',
  'text/plain',
]);

/** Browsers often send a generic type (or none) for these. */
const TYPES_BY_EXT: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.txt': 'text/plain',
  '.log': 'text/plain',
  '.csv': 'text/csv',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.doc': 'application/msword',
  '.xls': 'application/vnd.ms-excel',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.odt': 'application/vnd.oasis.opendocument.text',
  '.ods': 'application/vnd.oasis.opendocument.spreadsheet',
  '.odp': 'application/vnd.oasis.opendocument.presentation',
  '.zip': 'application/zip',
};

/** Files are written to UPLOAD_DIR/artifacts/<uuid><ext>; the original name is kept in the DB. */
export class ArtifactFileStore {
  private readonly root: string;
  private readonly dir: string;
  readonly upload: multer.Multer;

  constructor(uploadDir: string, maxBytes: number) {
    this.root = path.resolve(uploadDir);
    this.dir = path.join(this.root, SUBDIR);
    this.upload = multer({
      storage: multer.diskStorage({
        destination: (_req, _file, cb) => {
          mkdir(this.dir, { recursive: true }).then(() => cb(null, this.dir), (e) => cb(e, this.dir));
        },
        filename: (_req, file, cb) => cb(null, `${crypto.randomUUID()}${safeExt(file.originalname)}`),
      }),
      limits: { fileSize: maxBytes, files: 1, fields: 10 },
      defParamCharset: 'utf8', // browsers send raw UTF-8 file names (Cyrillic etc.)
    });
  }

  /** Describes a file multer just wrote. */
  describe(file: Express.Multer.File): StoredFile {
    const name = file.originalname.normalize('NFC').replace(/[\r\n\\/]+/g, '_').slice(0, 255) || 'file';
    const ext = path.extname(name).toLowerCase();
    const sent = file.mimetype && file.mimetype !== 'application/octet-stream' ? file.mimetype.toLowerCase() : '';
    return {
      path: `${SUBDIR}/${file.filename}`,
      name,
      mime: TYPES_BY_EXT[ext] ?? (sent || 'application/octet-stream'),
      size: file.size,
    };
  }

  absolute(relative: string): string {
    const abs = path.resolve(this.root, relative);
    if (!abs.startsWith(this.dir + path.sep)) throw new Error(`path outside of artifact storage: ${relative}`);
    return abs;
  }

  canInline(mime: string): boolean {
    return INLINE_TYPES.has(mime);
  }

  async remove(relative: string | null | undefined): Promise<void> {
    if (!relative) return;
    await unlink(this.absolute(relative)).catch(() => undefined);
  }

  /**
   * Deletes files no artifact points to: left behind when a task/project is deleted (rows cascade, files don't)
   * or when a request failed after upload. Fresh files are skipped so an upload in flight is never touched.
   */
  async sweep(referenced: Set<string>, minAgeMs = 60 * 60 * 1000): Promise<number> {
    const names = await readdir(this.dir).catch(() => [] as string[]);
    let removed = 0;
    for (const name of names) {
      const rel = `${SUBDIR}/${name}`;
      if (referenced.has(rel)) continue;
      const abs = path.join(this.dir, name);
      const st = await stat(abs).catch(() => null);
      if (!st?.isFile() || Date.now() - st.mtimeMs < minAgeMs) continue;
      await unlink(abs).catch(() => undefined);
      removed++;
    }
    return removed;
  }
}

function safeExt(name: string): string {
  const ext = path.extname(name).toLowerCase();
  return /^\.[a-z0-9]{1,10}$/.test(ext) ? ext : '';
}
