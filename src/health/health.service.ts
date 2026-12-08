
import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';

import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';

import { RabbitMQService } from '../messaging/rabbitmq.service';

@Injectable()
export class HealthService {
  private readonly logger = new Logger(
    HealthService.name,
  );

  constructor(
    @InjectConnection()
    private readonly connection: Connection,

    private readonly rabbitMQService: RabbitMQService,
  ) {}

  live() {
    return {
      status: 'ok',
    };
  }

  async ready() {
    try {
      if (
        this.connection.readyState !== 1 ||
        !this.connection.db
      ) {
        throw new Error('MongoDB indisponivel');
      }

      await this.withTimeout(
        this.connection.db.admin().ping(),
        3000,
      );

      const channel = await this.withTimeout(
        this.rabbitMQService.getChannel(),
        5000,
      );

      await this.withTimeout(
        channel.checkQueue(
          process.env.RABBITMQ_QUEUE ||
            'reservation.created',
        ),
        3000,
      );

      return {
        status: 'ok',
      };
    } catch (error) {
      this.logger.warn(
        `Readiness check falhou: ${String(error)}`,
      );

      throw new ServiceUnavailableException({
        status: 'unavailable',
      });
    }
  }

  private async withTimeout<T>(
    operation: Promise<T>,
    timeoutMs: number,
  ): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;

    try {
      return await Promise.race([
        operation,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            reject(new Error('Health check timeout'));
          }, timeoutMs);
        }),
      ]);
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }
}
