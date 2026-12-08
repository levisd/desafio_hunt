
import {
  IsString,
  IsNotEmpty,
  MaxLength,
  IsISO8601,
  Matches,
  ValidateIf,
} from 'class-validator';

export class UpdateEventDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name?: string;

  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @IsISO8601({
    strict: true,
    strictSeparator: true,
  })
  @Matches(/T\d{2}:\d{2}:\d{2}/)
  startsAt?: string;
}
