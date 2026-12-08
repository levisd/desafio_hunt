
import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { WorkerModule } from './worker.module';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.createApplicationContext(
    WorkerModule,
  );

  app.enableShutdownHooks();

  const logger = new Logger('WorkerBootstrap');

  logger.log('Worker de pagamentos iniciado com sucesso');
}

bootstrap().catch((error) => {
  console.error('Falha ao iniciar o Worker:', error);
  process.exit(1);
});
