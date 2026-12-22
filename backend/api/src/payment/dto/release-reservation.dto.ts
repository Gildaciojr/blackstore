import { Equals, IsString, Matches, MaxLength } from 'class-validator';

export class ReleaseReservationDto {
  /** O administrador declara ter conferido no PagBank que o PIX não foi pago. */
  @Equals(true)
  confirmedUnpaid!: boolean;

  /** O painel tem um login único: o nome identifica quem liberou. */
  @IsString()
  @Matches(/\S.+\S/)
  @MaxLength(80)
  responsible!: string;
}
