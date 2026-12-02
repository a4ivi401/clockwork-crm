import { pino } from 'pino';
import { App } from './app/App.js';
import { Container } from './app/Container.js';
import { Config } from './config/Config.js';
import { Migrator } from './core/db/Migrator.js';

const logger = pino({ level: process.env.LOG_LEVEL ?? 'info' });

async function main(): Promise<void> {
  const config = Config.fromEnv();
  const container = new Container(config);
  await new Migrator(container.db).run((m) => logger.info(m));

  const server = new App(container, logger).express.listen(config.port, () =>
    logger.info(`API listening on :${config.port}`),
  );

  const shutdown = (signal: string) => {
    logger.info(`${signal} received, shutting down`);
    server.close(() => container.db.close().finally(() => process.exit(0)));
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  logger.fatal({ err }, 'failed to start');
  process.exit(1);
});
