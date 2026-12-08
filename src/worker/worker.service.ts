
import { Injectable, Logger } from '@nestjs/common';

import {
  InjectModel,
  InjectConnection,
} from '@nestjs/mongoose';

import { Connection, Model, Types } from 'mongoose';

import {
  Reservation,
  ReservationDocument,
  ReservationStatus,
} from '../reservations/schemas/reservation.schema';

import {
  Seat,
  SeatDocument,
  SeatStatus,
} from '../events/schemas/seat.schema';

import { PaymentService } from './payment.service';

import {
  reservationsConfirmed,
  reservationsCanceled,
  reservationProcessingDuration,
} from '../observability/metrics';

@Injectable()
export class WorkerService {
  private readonly logger = new Logger(
    WorkerService.name,
  );

  constructor(
    @InjectModel(Reservation.name)
    private readonly reservationModel: Model<ReservationDocument>,

    @InjectModel(Seat.name)
    private readonly seatModel: Model<SeatDocument>,

    @InjectConnection()
    private readonly connection: Connection,

    private readonly paymentService: PaymentService,
  ) {}

  async processReservation(id: string): Promise<void> {
    if (!Types.ObjectId.isValid(id)) {
      throw new Error('ID de reserva invalido');
    }

    const reservationId = new Types.ObjectId(id);

    const reservation = await this.reservationModel
      .findById(reservationId)
      .exec();

    if (!reservation) {
      this.logger.warn(
        `Reserva nao encontrada: ${id}`,
      );
      return;
    }

    if (
      reservation.status !== ReservationStatus.PENDING
    ) {
      this.logger.log(
        `Reserva ja processada: ${id}`,
      );
      return;
    }

    const approved =
      await this.paymentService.process();

    const finalStatus = approved
      ? ReservationStatus.CONFIRMED
      : ReservationStatus.CANCELLED;

    const session = await this.connection.startSession();

    try {
      const changed = await session.withTransaction(
        async () => {
          const updated = await this.reservationModel
            .findOneAndUpdate(
              {
                _id: reservationId,
                status: ReservationStatus.PENDING,
              },
              {
                $set: {
                  status: finalStatus,
                },
              },
              {
                session,
                returnDocument: 'after',
              },
            )
            .exec();

          if (!updated) {
            return false;
          }

          const result = await this.seatModel.updateMany(
            {
              eventId: updated.eventId,
              seatId: { $in: updated.seatIds },
              reservationId,
              status: SeatStatus.HELD,
            },
            {
              $set: {
                status: approved
                  ? SeatStatus.SOLD
                  : SeatStatus.AVAILABLE,

                reservationId: approved
                  ? reservationId
                  : null,
              },
            },
            { session },
          );

          if (
            result.modifiedCount !==
            updated.seatIds.length
          ) {
            throw new Error(
              `Inconsistencia nos assentos da reserva ${id}`,
            );
          }

          return true;
        },
      );

      if (changed) {
        if (approved) {
          reservationsConfirmed.inc();
        } else {
          reservationsCanceled.inc();
        }

        const duration = Math.max(
          0,
          (Date.now() - reservation.createdAt.getTime()) / 1000,
        );

        reservationProcessingDuration.observe(
          { status: finalStatus },
          duration,
        );

        this.logger.log({
          event: 'reservation_processed',
          service: 'worker',
          reservation_id: id,
          status: finalStatus,
          approved,
          duration_ms: Math.round(duration * 1000),
        });
      } else {
        this.logger.log(
          `Reserva ${id} ja processada por outro worker`,
        );
      }
    } finally {
      await session.endSession();
    }
  }
}
