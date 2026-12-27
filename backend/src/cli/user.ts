#!/usr/bin/env node
/**
 * Master utility for managing CRM accounts (there is no self-registration).
 *   docker compose exec backend node dist/cli/user.js create <login> [--name "Имя"] [--password ...]
 *   docker compose exec backend node dist/cli/user.js list
 *   docker compose exec backend node dist/cli/user.js passwd <login> [--password ...]
 *   docker compose exec backend node dist/cli/user.js delete <login> --yes
 * Without --password a strong password is generated and printed once.
 */
import { randomBytes } from 'node:crypto';
import { Command } from 'commander';
import { Database } from '../core/db/Database.js';
import { Migrator } from '../core/db/Migrator.js';
import { PasswordHasher } from '../modules/auth/PasswordHasher.js';
import { UserRepository } from '../modules/users/UserRepository.js';

class UserAdminCli {
  private readonly db: Database;
  private readonly users: UserRepository;
  private readonly hasher = new PasswordHasher();

  constructor(databaseUrl: string) {
    this.db = new Database(databaseUrl);
    this.users = new UserRepository(this.db);
  }

  private generatePassword(): string {
    return randomBytes(12).toString('base64url');
  }

  private validatePassword(password: string): void {
    if (password.length < 8) throw new Error('Пароль должен быть не короче 8 символов');
  }

  async create(login: string, opts: { name?: string; password?: string }): Promise<void> {
    await new Migrator(this.db).run();
    if (!/^[a-zA-Z0-9._@-]{3,64}$/.test(login)) throw new Error('Логин: 3–64 символа, латиница/цифры/._@-');
    if (await this.users.findByLogin(login)) throw new Error(`Пользователь «${login}» уже существует`);
    const password = opts.password ?? this.generatePassword();
    this.validatePassword(password);
    const user = await this.users.create({ login, name: opts.name ?? login, passwordHash: await this.hasher.hash(password) });
    console.log(`Создан пользователь ${user.login} (${user.id})`);
    if (!opts.password) console.log(`Пароль: ${password}`);
  }

  async list(): Promise<void> {
    const users = await this.users.list();
    if (users.length === 0) return console.log('Пользователей нет');
    console.table(users.map((u) => ({ login: u.login, name: u.name, created: u.createdAt.toISOString() })));
  }

  async passwd(login: string, opts: { password?: string }): Promise<void> {
    const user = await this.users.findByLogin(login);
    if (!user) throw new Error(`Пользователь «${login}» не найден`);
    const password = opts.password ?? this.generatePassword();
    this.validatePassword(password);
    await new Migrator(this.db).run();
    await this.users.changePassword(user.id, await this.hasher.hash(password));
    console.log(`Пароль для ${login} обновлён`);
    if (!opts.password) console.log(`Новый пароль: ${password}`);
  }

  async remove(login: string, opts: { yes?: boolean }): Promise<void> {
    if (!opts.yes) throw new Error('Удаление необратимо (все проекты и время). Добавьте --yes');
    const user = await this.users.findByLogin(login);
    if (!user) throw new Error(`Пользователь «${login}» не найден`);
    await this.users.delete(user.id);
    console.log(`Пользователь ${login} удалён`);
  }

  close(): Promise<void> {
    return this.db.close();
  }
}

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('DATABASE_URL не задан');
  process.exit(1);
}
const cli = new UserAdminCli(databaseUrl);
const run = (fn: () => Promise<void>) => fn().catch((e: Error) => { console.error(`Ошибка: ${e.message}`); process.exitCode = 1; }).finally(() => cli.close());

const program = new Command('user').description('Управление пользователями Clockwork CRM');
program.command('create <login>').option('-n, --name <name>').option('-p, --password <password>')
  .action((login, opts) => run(() => cli.create(login, opts)));
program.command('list').action(() => run(() => cli.list()));
program.command('passwd <login>').option('-p, --password <password>')
  .action((login, opts) => run(() => cli.passwd(login, opts)));
program.command('delete <login>').option('--yes').action((login, opts) => run(() => cli.remove(login, opts)));
await program.parseAsync();
