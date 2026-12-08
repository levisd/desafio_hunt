
import {
  Injectable,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';

import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { randomUUID } from 'node:crypto';

import {
  Outbox,
  OutboxDocument,
} from './schemas/outbox.schema';

import { RabbitMQService } from '../messaging/rabbitmq.service';

@Injectable()
export class OutboxPublisherService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(
    OutboxPublisherService.name,
  );

  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;
  private stopping = false;

  constructor(
    @InjectModel(Outbox.name)
    private readonly outboxModel: Model<OutboxDocument>,

    private readonly rabbitMQService: RabbitMQService,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(() => {
      void this.processPending();
    }, 1000);

    void this.processPending();

    this.logger.log('Publicador da Outbox iniciado');
  }

  private async processPending(): Promise<void> {
    if (this.running || this.stopping) {
      return;
    }

    this.running = true;

    try {
      for (let i = 0; i < 20; i++) {
        if (this.stopping) {
          break;
        }

        const now = new Date();
        const lockToken = randomUUID();

        const message = await this.outboxModel
          .findOneAndUpdate(
            {
              publishedAt: null,
              $or: [
                { lockedUntil: null },
                { lockedUntil: { $lte: now } },
              ],
            },
            {
              $set: {
                lockToken,
                lockedUntil: new Date(
                  Date.now() + 30000,
                ),
              },
              $inc: { attempts: 1 },
            },
            {
              returnDocument: 'after',
              sort: { createdAt: 1 },
            },
          )
          .exec();

        if (!message) {
          break;
        }

        try {
          await this.rabbitMQService.publish(
            {
              type: message.type,
              reservationId:
                message.reservationId.toString(),
            },
            message._id.toString(),
          );

          await this.outboxModel.updateOne(
            {
              _id: message._id,
              lockToken,
              publishedAt: null,
            },
            {
              $set: {
                publishedAt: new Date(),
                lockedUntil: null,
                lockToken: null,
              },
            },
          );

          this.logger.log(
            `Mensagem publicada: ${message._id}`,
          );
        } catch (error) {
          this.logger.error(
            `Falha ao publicar mensagem ${message._id}: ${String(error)}`,
          );

          await this.outboxModel.updateOne(
            {
              _id: message._id,
              lockToken,
              publishedAt: null,
            },
            {
              $set: {
                lockedUntil: new Date(
                  Date.now() + 5000,
                ),
                lockToken: null,
              },
            },
          );

          break;
        }
      }
    } catch (error) {
      this.logger.error(
        `Erro no processamento da Outbox: ${String(error)}`,
      );
    } finally {
      this.running = false;
    }
  }

  onModuleDestroy(): void {
    this.stopping = true;

    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
