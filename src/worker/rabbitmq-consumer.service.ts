
import {
  Injectable,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';

import {
  connect,
  ChannelModel,
  Channel,
  ConsumeMessage,
} from 'amqplib';

import { Types } from 'mongoose';
import { WorkerService } from './worker.service';

@Injectable()
export class RabbitMQConsumerService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(
    RabbitMQConsumerService.name,
  );

  private connection: ChannelModel | null = null;
  private channel: Channel | null = null;

  private timer: ReturnType<typeof setTimeout> | null = null;
  private stopping = false;
  private connecting = false;

  private readonly url: string;
  private readonly queue: string;

  constructor(
    private readonly configService: ConfigService,
    private readonly workerService: WorkerService,
  ) {
    this.url =
      this.configService.getOrThrow<string>(
        'RABBITMQ_URL',
      );

    this.queue = this.configService.get<string>(
      'RABBITMQ_QUEUE',
      'reservation.created',
    );
  }

  onModuleInit(): void {
    void this.start();
  }

  private scheduleReconnect(): void {
    if (this.stopping || this.timer) {
      return;
    }

    this.timer = setTimeout(() => {
      this.timer = null;
      void this.start();
    }, 5000);
  }

  private async start(): Promise<void> {
    if (
      this.stopping ||
      this.connecting ||
      this.channel
    ) {
      return;
    }

    this.connecting = true;

    let connection: ChannelModel | null = null;

    try {
      connection = await connect(this.url, {
        timeout: 5000,
      });

      const currentConnection = connection;

      connection.on('error', (error: Error) => {
        this.logger.error(error.message);
      });

      connection.on('close', () => {
        if (this.connection === currentConnection) {
          this.connection = null;
          this.channel = null;
        }

        this.scheduleReconnect();
      });

      if (this.stopping) {
        await connection.close();
        return;
      }

      this.connection = connection;

      const channel =
        await connection.createChannel();

      this.channel = channel;

      channel.on('error', (error: Error) => {
        this.logger.error(error.message);
      });

      channel.on('close', () => {
        if (this.channel === channel) {
          this.channel = null;
        }

        void currentConnection
          .close()
          .catch(() => undefined);

        this.scheduleReconnect();
      });

      await channel.assertQueue(this.queue, {
        durable: true,
      });

      await channel.prefetch(10);

      await channel.consume(
        this.queue,
        (message) => {
          if (!message) {
            void channel.close().catch(() => undefined);
            return;
          }

          void this.handleMessage(channel, message);
        },
        {
          noAck: false,
        },
      );

      this.logger.log(
        `Worker consumindo fila: ${this.queue}`,
      );
    } catch (error) {
      this.logger.error(
        `Falha na conexao RabbitMQ: ${String(error)}`,
      );

      if (connection) {
        await connection
          .close()
          .catch(() => undefined);
      }

      this.connection = null;
      this.channel = null;

      this.scheduleReconnect();
    } finally {
      this.connecting = false;
    }
  }

  private async handleMessage(
    channel: Channel,
    message: ConsumeMessage,
  ): Promise<void> {
    let payload: {
      type?: string;
      reservationId?: string;
    };

    try {
      payload = JSON.parse(
        message.content.toString(),
      );

      if (
        !payload ||
        payload.type !== 'ReservationCreated' ||
        typeof payload.reservationId !== 'string' ||
        !Types.ObjectId.isValid(payload.reservationId)
      ) {
        throw new Error('Mensagem invalida');
      }
    } catch (error) {
      this.logger.error(
        `Mensagem descartada: ${String(error)}`,
      );

      try {
        channel.nack(message, false, false);
      } catch {
        // Canal encerrado.
      }

      return;
    }

    try {
      await this.workerService.processReservation(
        payload.reservationId,
      );

      channel.ack(message);

      this.logger.log(
        `Mensagem processada: ${payload.reservationId}`,
      );
    } catch (error) {
      this.logger.error(
        `Falha no processamento: ${String(error)}`,
      );

      await new Promise<void>((resolve) => {
        setTimeout(resolve, 1000);
      });

      try {
        channel.nack(message, false, true);
      } catch {
        // RabbitMQ reentrega mensagens sem ACK
        // quando a conexao e encerrada.
      }
    }
  }

  async onModuleDestroy(): Promise<void> {
    this.stopping = true;

    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }

    if (this.channel) {
      await this.channel
        .close()
        .catch(() => undefined);
    }

    if (this.connection) {
      await this.connection
        .close()
        .catch(() => undefined);
    }
  }
}
