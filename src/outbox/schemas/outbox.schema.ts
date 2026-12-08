
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type OutboxDocument = HydratedDocument<Outbox>;

@Schema({
  collection: 'outbox',
  timestamps: true,
  versionKey: false,
})
export class Outbox {
  @Prop({
    type: String,
    required: true,
  })
  type: string;

  @Prop({
    type: Types.ObjectId,
    required: true,
  })
  reservationId: Types.ObjectId;

  @Prop({
    type: Date,
    default: null,
  })
  publishedAt: Date | null;

  @Prop({
    type: Date,
    default: null,
  })
  lockedUntil: Date | null;

  @Prop({
    type: String,
    default: null,
  })
  lockToken: string | null;

  @Prop({
    type: Number,
    default: 0,
  })
  attempts: number;

  createdAt: Date;
  updatedAt: Date;
}

export const OutboxSchema =
  SchemaFactory.createForClass(Outbox);

OutboxSchema.index(
  { reservationId: 1, type: 1 },
  { unique: true },
);

OutboxSchema.index({
  publishedAt: 1,
  lockedUntil: 1,
  createdAt: 1,
});
