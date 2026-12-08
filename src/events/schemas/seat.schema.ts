
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type SeatDocument = HydratedDocument<Seat>;

export enum SeatStatus {
  AVAILABLE = 'AVAILABLE',
  HELD = 'HELD',
  SOLD = 'SOLD',
}

@Schema({
  collection: 'seats',
  timestamps: true,
  versionKey: false,
})
export class Seat {
  @Prop({
    type: Types.ObjectId,
    ref: 'Event',
    required: true,
  })
  eventId: Types.ObjectId;

  @Prop({
    type: String,
    required: true,
  })
  seatId: string;

  @Prop({
    type: String,
    enum: Object.values(SeatStatus),
    default: SeatStatus.AVAILABLE,
    required: true,
  })
  status: SeatStatus;

  @Prop({
    type: Types.ObjectId,
    ref: 'Reservation',
    default: null,
  })
  reservationId: Types.ObjectId | null;
}

export const SeatSchema = SchemaFactory.createForClass(Seat);

SeatSchema.index(
  { eventId: 1, seatId: 1 },
  { unique: true },
);

SeatSchema.index({ eventId: 1, status: 1 });
