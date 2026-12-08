
import {
  BadRequestException,
  ConsoleLogger,
  ValidationPipe,
} from '@nestjs/common';

import { NestFactory, HttpAdapterHost } from '@nestjs/core';
import { AppModule } from './app.module';

import { httpMetrics } from './observability/http-metrics';
import { ConflictMetricsFilter } from './observability/conflict-metrics.filter';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    logger: new ConsoleLogger({
      json: true,
    }),
  });

  app.use(httpMetrics);

  app.enableShutdownHooks();

  const { httpAdapter } = app.get(HttpAdapterHost);

  app.useGlobalFilters(
    new ConflictMetricsFilter(httpAdapter),
  );

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: (errors) =>
        new BadRequestException({
          code: 'VALIDATION_ERROR',
          message:
            errors
              .flatMap((error) =>
                Object.values(error.constraints ?? {}),
              )
              .join('; ') || 'Dados invalidos',
        }),
    }),
  );

  await app.listen(
    process.env.PORT ?? 3001,
    '0.0.0.0',
  );
}

bootstrap();
