
import {
  IsString,
  IsNotEmpty,
  MaxLength,
  IsISO8601,
  IsInt,
  Min,
  Max,
} from 'class-validator';

export class CreateEventDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @IsString()
  @IsISO8601({ strict: true, strictSeparator: true })
  startsAt: string;

  @IsInt()
  @Min(1)
  @Max(26)
  rows: number;

  @IsInt()
  @Min(1)
  @Max(100)
  seatsPerRow: number;
}
