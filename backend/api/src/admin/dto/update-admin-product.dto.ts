import { OmitType, PartialType } from '@nestjs/mapped-types';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsObject,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { ProductSize } from '@prisma/client';
import {
  AdminProductVariantDto,
  CreateAdminProductDto,
  MAX_STOCK,
} from './create-admin-product.dto';

/** Remoção explícita de um tamanho, com o estoque que o painel havia lido. */
export class RemovedVariantDto {
  @IsEnum(ProductSize)
  size!: ProductSize;

  @IsInt()
  @Min(0)
  @Max(MAX_STOCK)
  expectedStock!: number;
}

/** Campo ausente é permitido; null não é. */
const present = (_: object, value: unknown) => value !== undefined;

export class UpdateAdminProductDto extends PartialType(
  OmitType(CreateAdminProductDto, ['stock', 'variants'] as const),
) {
  @ValidateIf(present)
  @IsInt()
  @Min(0)
  @Max(MAX_STOCK)
  stock?: number;

  /** Estoque físico que o painel leu antes da edição (produto sem variações). */
  @ValidateIf(present)
  @IsInt()
  @Min(0)
  @Max(MAX_STOCK)
  expectedStock?: number;

  @ValidateIf(present)
  @IsArray()
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => AdminProductVariantDto)
  variants?: AdminProductVariantDto[];

  /**
   * Tamanhos removidos de propósito. A presença do campo (mesmo vazio) declara
   * que o cliente conhece o contrato atual; sem ele nenhuma variação é alterada.
   */
  @ValidateIf(present)
  @IsArray()
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => RemovedVariantDto)
  removedVariants?: RemovedVariantDto[];
}
