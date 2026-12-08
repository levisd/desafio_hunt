
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import {
  Outbox,
  OutboxSchema,
} from './schemas/outbox.schema';

import { MessagingModule } from '../messaging/messaging.module';
import { OutboxPublisherService } from './outbox-publisher.service';

@Module({
  imports: [
    MessagingModule,
    MongooseModule.forFeature([
      {
        name: Outbox.name,
        schema: OutboxSchema,
      },
    ]),
  ],
  providers: [OutboxPublisherService],
  exports: [MongooseModule],
})
export class OutboxModule {}
