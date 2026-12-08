
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomInt } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';

@Injectable()
export class PaymentService {
  private readonly minLatency: number;
  private readonly maxLatency: number;
  private readonly declineRate: number;

  constructor(
    private readonly configService: ConfigService,
  ) {
    this.minLatency = Number(
      this.configService.get(
        'PAYMENT_MIN_LATENCY_MS',
        200,
      ),
    );

    this.maxLatency = Number(
      this.configService.get(
        'PAYMENT_MAX_LATENCY_MS',
        1500,
      ),
    );

    this.declineRate = Number(
      this.configService.get(
        'PAYMENT_DECLINE_RATE',
        0.2,
      ),
    );

    if (
      !Number.isSafeInteger(this.minLatency) ||
      !Number.isSafeInteger(this.maxLatency) ||
      this.minLatency < 0 ||
      this.maxLatency < this.minLatency ||
      this.maxLatency > 2147483647
    ) {
      throw new Error(
        'Configuracao de latencia de pagamento invalida',
      );
    }

    if (
      !Number.isFinite(this.declineRate) ||
      this.declineRate < 0 ||
      this.declineRate > 1
    ) {
      throw new Error(
        'PAYMENT_DECLINE_RATE deve estar entre 0 e 1',
      );
    }
  }

  async process(): Promise<boolean> {
    const latency = randomInt(
      this.minLatency,
      this.maxLatency + 1,
    );

    await setTimeout(latency);

    return Math.random() >= this.declineRate;
  }
}
