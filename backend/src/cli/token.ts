#!/usr/bin/env node
/**
 * CLI utility for managing MCP personal access tokens.
 *   npm run token:dev -- create <login> --name "claude" [--scopes read,time:write,reports:write] [--days 90]
 *   npm run token:dev -- list <login>
 *   npm run token:dev -- revoke <login> <tokenId>
 *   npm run token:dev -- delete <login> <tokenId>
 */
import { Command } from 'commander';
import { Database } from '../core/db/Database.js';
import { Migrator } from '../core/db/Migrator.js';
import { ApiTokenRepository } from '../modules/mcp/ApiTokenRepository.js';
import { ApiTokenService } from '../modules/mcp/ApiTokenService.js';
import { MCP_SCOPES, type McpScope } from '../modules/mcp/McpScopes.js';
import { UserRepository } from '../modules/users/UserRepository.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('DATABASE_URL не задан');
  process.exit(1);
}

const db = new Database(databaseUrl);
const users = new UserRepository(db);
const service = new ApiTokenService(new ApiTokenRepository(db));

const run = (fn: () => Promise<void>) =>
  fn()
    .catch((e: Error) => {
      console.error(`Ошибка: ${e.message}`);
      process.exitCode = 1;
    })
    .finally(() => db.close());

const program = new Command('token').description('Управление MCP API-токенами Clockwork CRM');

program
  .command('create <login>')
  .requiredOption('-n, --name <name>', 'Название токена (например: claude-desktop)')
  .option('-s, --scopes <scopes>', 'Скоупы через запятую', 'read,time:write,reports:write')
  .option('-d, --days <days>', 'Срок жизни в днях')
  .action((login: string, opts: { name: string; scopes: string; days?: string }) =>
    run(async () => {
      await new Migrator(db).run();
      const user = await users.findByLogin(login);
      if (!user) throw new Error(`Пользователь «${login}» не найден`);

      const scopes = opts.scopes
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean) as McpScope[];
      const invalid = scopes.filter((s) => !MCP_SCOPES.includes(s));
      if (invalid.length > 0) throw new Error(`Неизвестные скоупы: ${invalid.join(', ')}`);

      const days = opts.days ? Number(opts.days) : undefined;
      if (days !== undefined && (!Number.isInteger(days) || days < 1 || days > 3650)) {
        throw new Error('Параметр --days должен быть целым числом от 1 до 3650');
      }

      const { plainToken, record } = await service.issue(user.id, opts.name, scopes, days);
      console.log(`Создан токен ${record.id} (${record.name}) [${record.scopes.join(', ')}]`);
      console.log(`Token (показывается один раз): ${plainToken}`);
    }),
  );

program.command('list <login>').action((login: string) =>
  run(async () => {
    const user = await users.findByLogin(login);
    if (!user) throw new Error(`Пользователь «${login}» не найден`);
    const list = await service.list(user.id);
    if (list.length === 0) return console.log('Токенов нет');
    console.table(
      list.map((r) => ({
        id: r.id,
        name: r.name,
        prefix: r.tokenPrefix,
        scopes: r.scopes.join(','),
        expires: r.expiresAt ? r.expiresAt.toISOString() : 'never',
        revoked: r.revokedAt ? r.revokedAt.toISOString() : '-',
        lastUsed: r.lastUsedAt ? r.lastUsedAt.toISOString() : '-',
      })),
    );
  }),
);

program.command('revoke <login> <tokenId>').action((login: string, tokenId: string) =>
  run(async () => {
    const user = await users.findByLogin(login);
    if (!user) throw new Error(`Пользователь «${login}» не найден`);
    const updated = await service.revoke(user.id, tokenId);
    console.log(`Токен ${updated.name} (${updated.id}) отозван`);
  }),
);

program.command('delete <login> <tokenId>').action((login: string, tokenId: string) =>
  run(async () => {
    const user = await users.findByLogin(login);
    if (!user) throw new Error(`Пользователь «${login}» не найден`);
    await service.delete(user.id, tokenId);
    console.log(`Токен ${tokenId} удалён`);
  }),
);

await program.parseAsync();
