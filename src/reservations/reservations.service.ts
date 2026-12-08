
import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ConflictException,
  UnprocessableEntityException,
} from '@nestjs/common';

import {
  InjectModel,
  InjectConnection,
} from '@nestjs/mongoose';

import { Connection, Model, Types } from 'mongoose';
import { createHash } from 'node:crypto';

import { reservationsCreated } from '../observability/metrics';

import {
  Reservation,
  ReservationDocument,
  ReservationStatus,
} from './schemas/reservation.schema';

import {
  Event,
  EventDocument,
} from '../events/schemas/event.schema';

import {
  Seat,
  SeatDocument,
  SeatStatus,
} from '../events/schemas/seat.schema';

import {
  Outbox,
  OutboxDocument,
} from '../outbox/schemas/outbox.schema';

import { CreateReservationDto } from './dto/create-reservation.dto';

@Injectable()
export class ReservationsService {
  constructor(
    @InjectModel(Reservation.name)
    private readonly reservationModel: Model<ReservationDocument>,

    @InjectModel(Event.name)
    private readonly eventModel: Model<EventDocument>,

    @InjectModel(Seat.name)
    private readonly seatModel: Model<SeatDocument>,

    @InjectModel(Outbox.name)
    private readonly outboxModel: Model<OutboxDocument>,

    @InjectConnection()
    private readonly connection: Connection,
  ) {}

  private formatReservation(
    reservation: ReservationDocument,
  ) {
    return {
      id: reservation._id.toString(),
      eventId: reservation.eventId.toString(),
      seatIds: reservation.seatIds,
      status: reservation.status,
      createdAt: reservation.createdAt.toISOString(),
      updatedAt: reservation.updatedAt.toISOString(),
    };
  }

  async create(
    id: string,
    dto: CreateReservationDto,
    idempotencyKey?: string,
  ) {
    if (
      !idempotencyKey ||
      !idempotencyKey.trim() ||
      idempotencyKey.length > 64
    ) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Idempotency-Key inválida ou ausente',
      });
    }

    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Evento não encontrado',
      });
    }

    const eventId = new Types.ObjectId(id);
    const seatIds = [...dto.seatIds].sort();

    const requestHash = createHash('sha256')
      .update(
        JSON.stringify({
          eventId: eventId.toString(),
          seatIds,
        }),
      )
      .digest('hex');

    const existing = await this.reservationModel
      .findOne({ idempotencyKey })
      .exec();

    if (existing) {
      if (existing.requestHash !== requestHash) {
        throw new UnprocessableEntityException({
          code: 'IDEMPOTENCY_KEY_REUSED',
          message: 'Chave utilizada com dados diferentes',
        });
      }

      return this.formatReservation(existing);
    }

    const session = await this.connection.startSession();

    try {
      const result = await session.withTransaction(
        async () => {
          const repeated = await this.reservationModel
            .findOne({ idempotencyKey })
            .session(session)
            .exec();

          if (repeated) {
            if (repeated.requestHash !== requestHash) {
              throw new UnprocessableEntityException({
                code: 'IDEMPOTENCY_KEY_REUSED',
                message: 'Chave utilizada com dados diferentes',
              });
            }

            return {
              reservation: this.formatReservation(repeated),
              created: false,
            };
          }

          const event = await this.eventModel
            .exists({ _id: eventId })
            .session(session);

          if (!event) {
            throw new NotFoundException({
              code: 'NOT_FOUND',
              message: 'Evento não encontrado',
            });
          }

          const seats = await this.seatModel
            .find({
              eventId,
              seatId: { $in: seatIds },
            })
            .session(session)
            .exec();

          if (seats.length !== seatIds.length) {
            throw new BadRequestException({
              code: 'VALIDATION_ERROR',
              message: 'Um ou mais assentos não existem',
            });
          }

          if (
            seats.some(
              (seat) =>
                seat.status !== SeatStatus.AVAILABLE,
            )
          ) {
            throw new ConflictException({
              code: 'SEAT_UNAVAILABLE',
              message: 'Um ou mais assentos indisponíveis',
            });
          }

          const reservationId = new Types.ObjectId();

          const update = await this.seatModel.updateMany(
            {
              eventId,
              seatId: { $in: seatIds },
              status: SeatStatus.AVAILABLE,
            },
            {
              $set: {
                status: SeatStatus.HELD,
                reservationId,
              },
            },
            { session },
          );

          if (
            update.modifiedCount !== seatIds.length
          ) {
            throw new ConflictException({
              code: 'SEAT_UNAVAILABLE',
              message: 'Um ou mais assentos indisponíveis',
            });
          }

          const [reservation] =
            await this.reservationModel.create(
              [
                {
                  _id: reservationId,
                  eventId,
                  seatIds,
                  status: ReservationStatus.PENDING,
                  idempotencyKey,
                  requestHash,
                },
              ],
              { session },
            );

          // Registra a mensagem na Outbox dentro
          // da mesma transação da reserva.
          await this.outboxModel.create(
            [
              {
                type: 'ReservationCreated',
                reservationId,
                publishedAt: null,
                lockedUntil: null,
                lockToken: null,
                attempts: 0,
              },
            ],
            { session },
          );

          return {
            reservation: this.formatReservation(reservation),
            created: true,
          };
        },
      );

      // Incrementa a métrica somente após o commit
      // bem-sucedido de uma nova reserva.
      if (result.created) {
        reservationsCreated.inc();
      }

      return result.reservation;
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 11000
      ) {
        const repeated = await this.reservationModel
          .findOne({ idempotencyKey })
          .exec();

        if (repeated) {
          if (repeated.requestHash !== requestHash) {
            throw new UnprocessableEntityException({
              code: 'IDEMPOTENCY_KEY_REUSED',
              message: 'Chave utilizada com dados diferentes',
            });
          }

          return this.formatReservation(repeated);
        }

        throw new ConflictException({
          code: 'IDEMPOTENCY_KEY_IN_PROGRESS',
          message: 'Solicitação em processamento',
        });
      }

      throw error;
    } finally {
      await session.endSession();
    }
  }

  async findOne(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Reserva não encontrada',
      });
    }

    const reservation = await this.reservationModel
      .findById(id)
      .exec();

    if (!reservation) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Reserva não encontrada',
      });
    }

    return this.formatReservation(reservation);
  }
}
