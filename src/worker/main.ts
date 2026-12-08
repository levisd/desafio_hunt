
import { ConsoleLogger, Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { createServer } from 'node:http';
import { WorkerModule } from './worker.module';
import { metricsRegistry } from '../observability/metrics';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(
    WorkerModule,
    {
      logger: new ConsoleLogger({
        json: true,
      }),
    },
  );

  app.enableShutdownHooks();

  const logger = new Logger('WorkerBootstrap');

  const metricsServer = createServer(async (req, res) => {
    if (req.url !== '/metrics') {
      res.writeHead(404);
      res.end();
      return;
    }

    try {
      res.writeHead(200, {
        'Content-Type': metricsRegistry.contentType,
      });

      res.end(await metricsRegistry.metrics());
    } catch {
      res.writeHead(500);
      res.end();
    }
  });

  metricsServer.listen(9464, '0.0.0.0', () => {
    logger.log('Metricas disponiveis na porta 9464');
  });

  process.once('SIGTERM', () => metricsServer.close());
  process.once('SIGINT', () => metricsServer.close());

  logger.log('Worker de pagamentos iniciado com sucesso');
}

bootstrap().catch((error) => {
  console.error(error);
  process.exit(1);
});
