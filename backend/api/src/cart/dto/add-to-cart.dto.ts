import { ProductSize, SalesChannel } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { MAX_LINE_QUANTITY } from '../../commerce/commerce';

export class AddToCartDto {
  @IsUUID()
  productId!: string;

  @IsInt()
  @Min(1)
  @Max(MAX_LINE_QUANTITY)
  quantity!: number;

  @IsOptional()
  @IsEnum(SalesChannel)
  channel?: SalesChannel;

  @IsUUID()
  customerId!: string;

  @IsOptional()
  @IsEnum(ProductSize)
  size?: ProductSize;

  @IsOptional()
  @IsUUID()
  variantId?: string;

  /**
   * Envio da sacola do visitante: a quantidade final desejada. Repetir o mesmo
   * envio (timeout, recarga, outra aba) não soma de novo.
   */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_LINE_QUANTITY)
  targetQuantity?: number;
}

export class BatchItemDto {
  /** Ausente somente em produto de tamanho único. */
  @IsOptional()
  @IsUUID()
  variantId?: string;

  /** Quantidade a somar nesta compra. */
  @IsInt()
  @Min(1)
  @Max(MAX_LINE_QUANTITY)
  quantity!: number;
}

/** Vários tamanhos do mesmo produto, gravados todos ou nenhum. */
export class AddBatchDto {
  @IsUUID()
  customerId!: string;

  @IsUUID()
  productId!: string;

  @IsEnum(SalesChannel)
  channel!: SalesChannel;

  /**
   * Identifica uma intenção de compra. O reenvio após uma resposta perdida repete o
   * mesmo valor e não soma de novo; uma nova compra usa outro.
   */
  @IsUUID()
  operationId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(5)
  @ValidateNested({ each: true })
  @Type(() => BatchItemDto)
  items!: BatchItemDto[];
}

export class ConvertToRetailDto {
  /** Valor no varejo, em centavos, das peças de atacado que o cliente confirmou. */
  @IsOptional()
  @IsInt()
  @Min(0)
  expectedRetailCents?: number;
}
