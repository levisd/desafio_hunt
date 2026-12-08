
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type ReservationDocument =
  HydratedDocument<Reservation>;

export enum ReservationStatus {
  PENDING = 'PENDING',
  CONFIRMED = 'CONFIRMED',
  CANCELLED = 'CANCELLED',
}

@Schema({
  collection: 'reservations',
  timestamps: true,
  versionKey: false,
})
export class Reservation {
  @Prop({
    type: Types.ObjectId,
    ref: 'Event',
    required: true,
  })
  eventId: Types.ObjectId;

  @Prop({
    type: [String],
    required: true,
  })
  seatIds: string[];

  @Prop({
    type: String,
    enum: Object.values(ReservationStatus),
    default: ReservationStatus.PENDING,
    required: true,
  })
  status: ReservationStatus;

  @Prop({
    type: String,
    required: true,
    maxlength: 64,
  })
  idempotencyKey: string;

  @Prop({
    type: String,
    required: true,
  })
  requestHash: string;

  createdAt: Date;
  updatedAt: Date;
}

export const ReservationSchema =
  SchemaFactory.createForClass(Reservation);

ReservationSchema.index(
  { idempotencyKey: 1 },
  { unique: true },
);

ReservationSchema.index({
  eventId: 1,
  status: 1,
});

ReservationSchema.index({
  status: 1,
  createdAt: 1,
});
