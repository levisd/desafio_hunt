
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import { ReservationsController } from './reservations.controller';
import { ReservationsService } from './reservations.service';

import { EventsModule } from '../events/events.module';
import { OutboxModule } from '../outbox/outbox.module';

import {
  Reservation,
  ReservationSchema,
} from './schemas/reservation.schema';

@Module({
  imports: [
    EventsModule,
    OutboxModule,
    MongooseModule.forFeature([
      {
        name: Reservation.name,
        schema: ReservationSchema,
      },
    ]),
  ],
  controllers: [ReservationsController],
  providers: [ReservationsService],
  exports: [ReservationsService],
})
export class ReservationsModule {}
