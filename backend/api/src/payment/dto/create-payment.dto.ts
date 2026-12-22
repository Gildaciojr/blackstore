import { IsIn, IsInt, IsOptional, IsString, Min } from 'class-validator';

export class CreatePaymentDto {
  @IsString()
  orderId!: string;

  @IsString()
  @IsIn(['pix', 'card'])
  method!: 'pix' | 'card';

  // CARTÃO
  @IsString()
  @IsOptional()
  cardToken?: string;

  @IsInt()
  @Min(1)
  @IsOptional()
  installments?: number;

  @IsString()
  @IsOptional()
  holderName?: string;

  /**
   * Número da tentativa recusada que o cliente viu ao pedir outra. Sem ele, ou se
   * estiver desatualizado, a requisição é tratada como repetição e não cobra de novo.
   */
  @IsInt()
  @Min(0)
  @IsOptional()
  afterAttempt?: number;
}
