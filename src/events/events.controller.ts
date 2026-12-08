
import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Patch,
  Headers,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';

import { EventsService } from './events.service';
import { CreateEventDto } from './dto/create-event.dto';
import { UpdateEventDto } from './dto/update-event.dto';

@Controller('events')
export class EventsController {
  constructor(
    private readonly eventsService: EventsService,
  ) {}

  @Post()
  async create(
    @Body() dto: CreateEventDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const event = await this.eventsService.create(dto);

    response.setHeader('ETag', `"${event.version}"`);

    return event;
  }

  @Get(':id')
  async findOne(
    @Param('id') id: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    const event = await this.eventsService.findOne(id);

    response.setHeader('ETag', `"${event.version}"`);

    return event;
  }

  @Get(':id/seats')
  async findSeats(@Param('id') id: string) {
    return this.eventsService.findSeats(id);
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateEventDto,
    @Headers('if-match') ifMatch: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ) {
    const event = await this.eventsService.update(
      id,
      dto,
      ifMatch,
    );

    response.setHeader('ETag', `"${event.version}"`);

    return event;
  }
}
