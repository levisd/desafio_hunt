
import {
  IsArray,
  ArrayMinSize,
  ArrayMaxSize,
  ArrayUnique,
  IsString,
  Matches,
} from 'class-validator';

export class CreateReservationDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(6)
  @ArrayUnique()
  @IsString({ each: true })
  @Matches(/^[A-Z][1-9][0-9]*$/, {
    each: true,
  })
  seatIds: string[];
}
