
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type EventDocument = HydratedDocument<Event>;

@Schema({
  collection: 'events',
  timestamps: true,
  versionKey: false,
})
export class Event {
  @Prop({
    required: true,
    minlength: 1,
    maxlength: 200,
  })
  name: string;

  @Prop({
    required: true,
    type: Date,
  })
  startsAt: Date;

  @Prop({
    required: true,
    default: 1,
    min: 1,
  })
  version: number;

  @Prop({
    required: true,
    min: 1,
    max: 26,
  })
  rows: number;

  @Prop({
    required: true,
    min: 1,
    max: 100,
  })
  seatsPerRow: number;
}

export const EventSchema = SchemaFactory.createForClass(Event);
