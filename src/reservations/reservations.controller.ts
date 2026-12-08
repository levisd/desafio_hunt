
import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
} from '@nestjs/common';

import { ReservationsService } from './reservations.service';
import { CreateReservationDto } from './dto/create-reservation.dto';

@Controller()
export class ReservationsController {
  constructor(
    private readonly reservationsService: ReservationsService,
  ) {}

  @Post('events/:eventId/reservations')
  async create(
    @Param('eventId') eventId: string,
    @Body() dto: CreateReservationDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.reservationsService.create(
      eventId,
      dto,
      idempotencyKey,
    );
  }

  @Get('reservations/:reservationId')
  async findOne(
    @Param('reservationId') reservationId: string,
  ) {
    return this.reservationsService.findOne(
      reservationId,
    );
  }
}
