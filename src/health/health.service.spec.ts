
import { Test, TestingModule } from '@nestjs/testing';
import { getConnectionToken } from '@nestjs/mongoose';
import { HealthService } from './health.service';
import { RabbitMQService } from '../messaging/rabbitmq.service';

describe('HealthService', () => {
  let service: HealthService;

  beforeEach(async () => {
    const module: TestingModule =
      await Test.createTestingModule({
        providers: [
          HealthService,
          {
            provide: getConnectionToken(),
            useValue: {
              readyState: 1,
              db: {
                admin: () => ({
                  ping: jest.fn().mockResolvedValue({
                    ok: 1,
                  }),
                }),
              },
            },
          },
          {
            provide: RabbitMQService,
            useValue: {
              isConnected: jest.fn().mockReturnValue(true),
              getChannel: jest.fn().mockResolvedValue({
                checkQueue: jest.fn().mockResolvedValue({}),
              }),
            },
          },
        ],
      }).compile();

    service = module.get<HealthService>(HealthService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
