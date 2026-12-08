
import { Module } from '@nestjs/common';

import {
  ConfigModule,
  ConfigService,
} from '@nestjs/config';

import { MongooseModule } from '@nestjs/mongoose';

import {
  Reservation,
  ReservationSchema,
} from '../reservations/schemas/reservation.schema';

import {
  Seat,
  SeatSchema,
} from '../events/schemas/seat.schema';

import { PaymentService } from './payment.service';
import { WorkerService } from './worker.service';
import { RabbitMQConsumerService } from './rabbitmq-consumer.service';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),

    MongooseModule.forRootAsync({
      inject: [ConfigService],

      useFactory: (configService: ConfigService) => ({
        uri: configService.getOrThrow<string>(
          'MONGODB_URI',
        ),
      }),
    }),

    MongooseModule.forFeature([
      {
        name: Reservation.name,
        schema: ReservationSchema,
      },
      {
        name: Seat.name,
        schema: SeatSchema,
      },
    ]),
  ],

  providers: [
    PaymentService,
    WorkerService,
    RabbitMQConsumerService,
  ],
})
export class WorkerModule {}
