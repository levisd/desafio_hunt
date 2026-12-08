
import { Test, TestingModule } from '@nestjs/testing';
import {
  getConnectionToken,
  getModelToken,
} from '@nestjs/mongoose';

import { ReservationsService } from './reservations.service';
import { Reservation } from './schemas/reservation.schema';
import { Event } from '../events/schemas/event.schema';
import { Seat } from '../events/schemas/seat.schema';
import { Outbox } from '../outbox/schemas/outbox.schema';

describe('ReservationsService', () => {
  let service: ReservationsService;

  beforeEach(async () => {
    const module: TestingModule =
      await Test.createTestingModule({
        providers: [
          ReservationsService,
          {
            provide: getModelToken(Reservation.name),
            useValue: {},
          },
          {
            provide: getModelToken(Event.name),
            useValue: {},
          },
          {
            provide: getModelToken(Seat.name),
            useValue: {},
          },
          {
            provide: getModelToken(Outbox.name),
            useValue: {},
          },
          {
            provide: getConnectionToken(),
            useValue: {},
          },
        ],
      }).compile();

    service = module.get<ReservationsService>(
      ReservationsService,
    );
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should reject a missing idempotency key', async () => {
    await expect(
      service.create(
        '6b177043faf45fd0a99a99cd',
        { seatIds: ['A1'] },
      ),
    ).rejects.toMatchObject({
      response: {
        code: 'VALIDATION_ERROR',
      },
    });
  });

  it('should reject an invalid event ID', async () => {
    await expect(
      service.create(
        'invalid-id',
        { seatIds: ['A1'] },
        'test-key',
      ),
    ).rejects.toMatchObject({
      response: {
        code: 'NOT_FOUND',
      },
    });
  });

  it('should reject an invalid reservation ID', async () => {
    await expect(
      service.findOne('invalid-id'),
    ).rejects.toMatchObject({
      response: {
        code: 'NOT_FOUND',
      },
    });
  });
});
