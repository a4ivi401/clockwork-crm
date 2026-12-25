import { pino } from 'pino';
import { App } from './app/App.js';
import { Container } from './app/Container.js';
import { Config } from './config/Config.js';
import { Migrator } from './core/db/Migrator.js';

const logger = pino({
  level: process.env.LOG_LEVEL ?? 'info',
  redact: ['req.headers.authorization', 'req.headers.cookie'],
});

async function main(): Promise<void> {
  const config = Config.fromEnv();
  const container = new Container(config, logger);
  await new Migrator(container.db).run((m) => logger.info(m));

  // Files of artifacts deleted together with their task/project are cleaned up here (rows cascade, files don't).
  const sweep = () =>
    container.artifacts.sweepOrphanFiles().then(
      (n) => n && logger.info(`removed ${n} orphaned artifact file(s)`),
      (err) => logger.warn({ err }, 'artifact file sweep failed'),
    );
  void sweep();
  setInterval(sweep, 6 * 60 * 60 * 1000).unref();

  const server = new App(container, logger).express.listen(config.port, () =>
    logger.info(`API listening on :${config.port}`),
  );

  const shutdown = (signal: string) => {
    logger.info(`${signal} received, shutting down`);
    // Open MCP streams would keep server.close() waiting, so they are ended first.
    void container.mcpController
      .close()
      .catch((err) => logger.warn({ err }, 'mcp shutdown failed'))
      .then(() => server.close(() => container.db.close().finally(() => process.exit(0))));
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  logger.fatal({ err }, 'failed to start');
  process.exit(1);
});
