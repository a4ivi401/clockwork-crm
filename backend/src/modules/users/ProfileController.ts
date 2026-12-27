import { LOCALES } from '../../core/i18n/Locale.js';
import { mkdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import multer from 'multer';
import { z } from 'zod';
import { BaseController } from '../../core/http/BaseController.js';
import { NotFoundError, UnauthorizedError, ValidationError } from '../../core/errors/AppError.js';
import type { PasswordHasher } from '../auth/PasswordHasher.js';
import type { UserRepository } from './UserRepository.js';
import { toProfile } from './User.js';

const UpdateProfileSchema = z.object({
  name: z.string().trim().max(200).optional(),
  hourlyRate: z.number().min(0).max(100000).optional(),
  paymentDetails: z.string().max(2000).optional(),
  locale: z.enum(LOCALES).optional(),
});

const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(200),
});

const AVATAR_TYPES: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
};

export class ProfileController extends BaseController {
  private readonly upload: multer.Multer;

  constructor(
    private readonly users: UserRepository,
    private readonly hasher: PasswordHasher,
    private readonly uploadDir: string,
  ) {
    super();
    const avatarsDir = path.join(uploadDir, 'avatars');
    this.upload = multer({
      storage: multer.diskStorage({
        destination: (_req, _file, cb) => {
          mkdir(avatarsDir, { recursive: true }).then(() => cb(null, avatarsDir), (e) => cb(e, avatarsDir));
        },
        filename: (_req, file, cb) => cb(null, `${crypto.randomUUID()}${AVATAR_TYPES[file.mimetype]}`),
      }),
      limits: { fileSize: 5 * 1024 * 1024, files: 1 },
      fileFilter: (_req, file, cb) => {
        if (AVATAR_TYPES[file.mimetype]) cb(null, true);
        else cb(new ValidationError('validation.imageType'));
      },
    });
  }

  protected registerRoutes(): void {
    this.router.get(
      '/',
      this.handle(async (req) => {
        const user = await this.users.findById(this.userId(req));
        if (!user) throw new NotFoundError('notFound.user');
        return toProfile(user);
      }),
    );

    this.router.patch(
      '/',
      this.handle(async (req) => {
        const patch = this.parse(UpdateProfileSchema, req.body);
        const user = await this.users.update(this.userId(req), patch);
        if (!user) throw new NotFoundError('notFound.user');
        return toProfile(user);
      }),
    );

    this.router.post(
      '/password',
      this.handle(async (req) => {
        const { currentPassword, newPassword } = this.parse(ChangePasswordSchema, req.body);
        const user = await this.users.findById(this.userId(req));
        if (!user) throw new NotFoundError('notFound.user');
        if (!(await this.hasher.verify(currentPassword, user.passwordHash))) {
          throw new UnauthorizedError('auth.wrongCurrentPassword');
        }
        // Every other session is signed out; the one making the change stays.
        await this.users.changePassword(user.id, await this.hasher.hash(newPassword), req.sessionId);
      }),
    );

    this.router.post(
      '/avatar',
      this.upload.single('avatar'),
      this.handle(async (req) => {
        if (!req.file) throw new ValidationError('validation.noFile');
        const userId = this.userId(req);
        const before = await this.users.findById(userId);
        const user = await this.users.update(userId, { avatarPath: `avatars/${req.file.filename}` });
        if (before?.avatarPath) await this.removeFile(before.avatarPath);
        return toProfile(user!);
      }),
    );

    this.router.delete(
      '/avatar',
      this.handle(async (req) => {
        const userId = this.userId(req);
        const before = await this.users.findById(userId);
        const user = await this.users.update(userId, { avatarPath: null });
        if (before?.avatarPath) await this.removeFile(before.avatarPath);
        return toProfile(user!);
      }),
    );
  }

  private async removeFile(relative: string): Promise<void> {
    await unlink(path.join(this.uploadDir, relative)).catch(() => undefined);
  }
}
