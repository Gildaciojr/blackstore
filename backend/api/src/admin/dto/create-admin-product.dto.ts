import {
  IsArray,
  IsEnum,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ProductSize } from '@prisma/client';

/** Teto por tamanho, para que a soma do produto caiba em um inteiro do banco. */
export const MAX_STOCK = 100_000_000;

export class AdminProductVariantDto {
  @IsEnum(ProductSize)
  size!: ProductSize;

  @IsInt()
  @Min(0)
  @Max(MAX_STOCK)
  stock!: number;

  /** Estoque físico que o painel leu antes da edição. Usado só na atualização. */
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsInt()
  @Min(0)
  @Max(MAX_STOCK)
  expectedStock?: number;
}

export class CreateAdminProductDto {
  @IsString()
  name!: string;

  @IsString()
  slug!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsNumber()
  price!: number;

  @IsOptional()
  @IsNumber()
  oldPrice?: number;

  @IsString()
  image!: string;

  @IsInt()
  @Min(0)
  @Max(MAX_STOCK)
  stock!: number;

  @IsUUID()
  categoryId!: string;

  @IsOptional()
  @IsArray()
  medias?: string[];

  /**
   * 🔥 VARIANTS
   */
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsArray()
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => AdminProductVariantDto)
  variants?: AdminProductVariantDto[];
}
