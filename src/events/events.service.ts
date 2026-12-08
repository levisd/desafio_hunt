import {
  Injectable,
  NotFoundException,
  BadRequestException,
  HttpException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model, Types } from 'mongoose';
import { UpdateEventDto } from './dto/update-event.dto';

import { CreateEventDto } from './dto/create-event.dto';
import { Event, EventDocument } from './schemas/event.schema';
import {
  Seat,
  SeatDocument,
  SeatStatus,
} from './schemas/seat.schema';

@Injectable()
export class EventsService {
  constructor(
    @InjectModel(Event.name)
    private readonly eventModel: Model<EventDocument>,

    @InjectModel(Seat.name)
    private readonly seatModel: Model<SeatDocument>,

    @InjectConnection()
    private readonly connection: Connection,
  ) {}

  async create(dto: CreateEventDto) {
    const session = await this.connection.startSession();

    try {
      const eventId = new Types.ObjectId();
      const total = dto.rows * dto.seatsPerRow;
      const startsAt = new Date(dto.startsAt);

      await session.withTransaction(async () => {
        await this.eventModel.create(
          [
            {
              _id: eventId,
              name: dto.name,
              startsAt,
              rows: dto.rows,
              seatsPerRow: dto.seatsPerRow,
              version: 1,
            },
          ],
          { session },
        );

        const seats: Seat[] = [];

        for (let row = 0; row < dto.rows; row++) {
          const rowLetter = String.fromCharCode(65 + row);

          for (let number = 1; number <= dto.seatsPerRow; number++) {
            seats.push({
              eventId,
              seatId: `${rowLetter}${number}`,
              status: SeatStatus.AVAILABLE,
              reservationId: null,
            });
          }
        }

        await this.seatModel.insertMany(seats, { session });
      });

      return {
        id: eventId.toString(),
        name: dto.name,
        startsAt: startsAt.toISOString(),
        version: 1,
        seats: {
          total,
          available: total,
          held: 0,
          sold: 0,
        },
      };
    } finally {
      await session.endSession();
    }
  }

  async findOne(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Evento não encontrado',
      });
    }

    const eventId = new Types.ObjectId(id);

    const event = await this.eventModel
      .findById(eventId)
      .lean()
      .exec();

    if (!event) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Evento não encontrado',
      });
    }

    const counters = await this.seatModel.aggregate<{
      _id: SeatStatus;
      count: number;
    }>([
      {
        $match: { eventId },
      },
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
        },
      },
    ]);

    const counts = new Map(
      counters.map((item) => [item._id, item.count]),
    );

    const available = counts.get(SeatStatus.AVAILABLE) ?? 0;
    const held = counts.get(SeatStatus.HELD) ?? 0;
    const sold = counts.get(SeatStatus.SOLD) ?? 0;

    return {
      id: event._id.toString(),
      name: event.name,
      startsAt: event.startsAt.toISOString(),
      version: event.version,
      seats: {
        total: available + held + sold,
        available,
        held,
        sold,
      },
    };
  }

  async findSeats(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Evento não encontrado',
      });
    }

    const eventId = new Types.ObjectId(id);

    const exists = await this.eventModel.exists({
      _id: eventId,
    });

    if (!exists) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Evento não encontrado',
      });
    }

    const seats = await this.seatModel
      .find({ eventId })
      .lean()
      .exec();

    return seats.map((seat) => ({
      id: seat.seatId,
      status: seat.status,
      reservationId: seat.reservationId?.toString() ?? null,
    }));
  }

  async update(
    id: string,
    dto: UpdateEventDto,
    ifMatch?: string,
  ) {
    if (!ifMatch) {
      throw new HttpException(
        {
          code: 'PRECONDITION_REQUIRED',
          message: 'O cabeçalho If-Match é obrigatório',
        },
        428,
      );
    }

    const match = /^"([1-9]\d*)"$/.exec(ifMatch.trim());
    const expectedVersion = match ? Number(match[1]) : NaN;

    if (!Number.isSafeInteger(expectedVersion)) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'If-Match inválido',
      });
    }

    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Evento não encontrado',
      });
    }

    const changes: { name?: string; startsAt?: Date } = {};

    if (dto.name !== undefined) {
      changes.name = dto.name;
    }

    if (dto.startsAt !== undefined) {
      changes.startsAt = new Date(dto.startsAt);
    }

    if (Object.keys(changes).length === 0) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Informe pelo menos um campo para atualizar',
      });
    }

    const eventId = new Types.ObjectId(id);

    const updated = await this.eventModel
      .findOneAndUpdate(
        {
          _id: eventId,
          version: expectedVersion,
        },
        {
          $set: changes,
          $inc: { version: 1 },
        },
        {
          new: true,
          runValidators: true,
        },
      )
      .lean()
      .exec();

    if (!updated) {
      const exists = await this.eventModel.exists({
        _id: eventId,
      });

      if (!exists) {
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: 'Evento não encontrado',
        });
      }

      throw new HttpException(
        {
          code: 'VERSION_MISMATCH',
          message: 'A versão do evento está desatualizada',
        },
        412,
      );
    }

    const seats = await this.seatModel.aggregate<{
      _id: SeatStatus;
      count: number;
    }>([
      { $match: { eventId } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]);

    const counts = new Map(
      seats.map((item) => [item._id, item.count]),
    );

    const available = counts.get(SeatStatus.AVAILABLE) ?? 0;
    const held = counts.get(SeatStatus.HELD) ?? 0;
    const sold = counts.get(SeatStatus.SOLD) ?? 0;

    return {
      id: updated._id.toString(),
      name: updated.name,
      startsAt: updated.startsAt.toISOString(),
      version: updated.version,
      seats: {
        total: available + held + sold,
        available,
        held,
        sold,
      },
    };
  }


}
