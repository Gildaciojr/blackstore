import {
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { SUPPLY_STATUSES } from './commerce';

export class UpdateCommerceDto {
  /** `updatedAt` lido pelo painel: uma tela antiga não sobrescreve o que mudou depois. */
  @IsISO8601()
  expectedUpdatedAt!: string;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsBoolean()
  enabled?: boolean;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsInt()
  @Min(1)
  @Max(1000)
  wholesaleMinPieces?: number;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  wholesaleDiscountCents?: number;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsInt()
  @Min(1)
  @Max(90)
  preparationMinDays?: number;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsInt()
  @Min(1)
  @Max(90)
  preparationMaxDays?: number;
}

export class AllocateSupplyDto {
  /** Vazio separa tudo o que o estoque atual permitir, do pedido mais antigo ao mais novo. */
  @IsOptional()
  @IsUUID()
  orderId?: string;
}

export class SupplyStatusDto {
  @IsIn(SUPPLY_STATUSES)
  status!: (typeof SUPPLY_STATUSES)[number];

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
