
import { Test, TestingModule } from '@nestjs/testing';
import {
  getModelToken,
  getConnectionToken,
} from '@nestjs/mongoose';

import { EventsService } from './events.service';
import { Event } from './schemas/event.schema';
import { Seat } from './schemas/seat.schema';

describe('EventsService', () => {
  let service: EventsService;

  beforeEach(async () => {
    const module: TestingModule =
      await Test.createTestingModule({
        providers: [
          EventsService,
          {
            provide: getModelToken(Event.name),
            useValue: {},
          },
          {
            provide: getModelToken(Seat.name),
            useValue: {},
          },
          {
            provide: getConnectionToken(),
            useValue: {},
          },
        ],
      }).compile();

    service = module.get<EventsService>(EventsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should reject an invalid event ID', async () => {
    await expect(
      service.findOne('invalid-id'),
    ).rejects.toMatchObject({
      response: {
        code: 'NOT_FOUND',
      },
    });
  });
});
