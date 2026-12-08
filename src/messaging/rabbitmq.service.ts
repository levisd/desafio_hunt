
import {
  Injectable,
  Logger,
  OnModuleDestroy,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';

import {
  connect,
  ChannelModel,
  ConfirmChannel,
} from 'amqplib';

@Injectable()
export class RabbitMQService implements OnModuleDestroy {
  private readonly logger = new Logger(RabbitMQService.name);

  private connection: ChannelModel | null = null;
  private channel: ConfirmChannel | null = null;
  private connecting: Promise<ConfirmChannel> | null = null;

  private readonly url: string;
  private readonly queue: string;

  constructor(
    private readonly configService: ConfigService,
  ) {
    this.url =
      this.configService.getOrThrow<string>('RABBITMQ_URL');

    this.queue =
      this.configService.get<string>(
        'RABBITMQ_QUEUE',
        'reservation.created',
      );
  }

  async getChannel(): Promise<ConfirmChannel> {
    if (this.channel) {
      return this.channel;
    }

    if (!this.connecting) {
      this.connecting = this.createConnection();
    }

    try {
      return await this.connecting;
    } finally {
      this.connecting = null;
    }
  }

  private async createConnection(): Promise<ConfirmChannel> {
    const connection = await connect(this.url, {
      timeout: 5000,
    });

    connection.on('error', (error: Error) => {
      this.logger.error(error.message);
    });

    connection.on('close', () => {
      if (this.connection === connection) {
        this.connection = null;
        this.channel = null;
      }

      this.logger.warn('Conexao RabbitMQ encerrada');
    });

    try {
      const channel = await connection.createConfirmChannel();

      channel.on('error', (error: Error) => {
        this.logger.error(error.message);
      });

      channel.on('close', () => {
        if (this.channel === channel) {
          this.channel = null;
          this.connection = null;

          void connection.close().catch(() => undefined);
        }
      });

      await channel.assertQueue(this.queue, {
        durable: true,
      });

      this.connection = connection;
      this.channel = channel;

      this.logger.log(
        `RabbitMQ conectado. Fila: ${this.queue}`,
      );

      return channel;
    } catch (error) {
      await connection.close().catch(() => undefined);
      throw error;
    }
  }

  async publish(
    payload: object,
    messageId: string,
  ): Promise<void> {
    const channel = await this.getChannel();

    await new Promise<void>((resolve, reject) => {
      channel.sendToQueue(
        this.queue,
        Buffer.from(JSON.stringify(payload)),
        {
          persistent: true,
          contentType: 'application/json',
          messageId,
          timestamp: Math.floor(Date.now() / 1000),
        },
        (error) => {
          if (error) {
            reject(error);
          } else {
            resolve();
          }
        },
      );
    });
  }

  isConnected(): boolean {
    return this.connection !== null &&
      this.channel !== null;
  }

  async onModuleDestroy(): Promise<void> {
    const channel = this.channel;
    const connection = this.connection;

    this.channel = null;
    this.connection = null;

    if (channel) {
      await channel.close().catch(() => undefined);
    }

    if (connection) {
      await connection.close().catch(() => undefined);
    }
  }
}
