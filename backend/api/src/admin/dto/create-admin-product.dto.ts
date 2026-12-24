import {
  IsArray,
  IsBoolean,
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

/** Preço e venda de um tamanho. `price: null` volta a usar o preço do produto. */
export class VariantSettingDto {
  @IsEnum(ProductSize)
  size!: ProductSize;

  @ValidateIf((_, value: unknown) => value !== undefined && value !== null)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(1_000_000)
  price?: number | null;

  @IsOptional()
  @IsBoolean()
  active?: boolean;

  /** Valores lidos pelo painel: só o que o administrador mudou é gravado. */
  @ValidateIf((_, value: unknown) => value !== undefined && value !== null)
  @IsNumber()
  expectedPrice?: number | null;

  @IsOptional()
  @IsBoolean()
  expectedActive?: boolean;
}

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

  /** Somente para acessórios sem grade PP a GG. */
  @IsOptional()
  @IsBoolean()
  singleSize?: boolean;

  @IsOptional()
  @IsNumber()
  expectedPrice?: number;

  @ValidateIf((_, value: unknown) => value !== undefined && value !== null)
  @IsNumber()
  expectedOldPrice?: number | null;

  @IsOptional()
  @IsBoolean()
  expectedActive?: boolean;

  @IsOptional()
  @IsBoolean()
  expectedWholesaleEnabled?: boolean;

  @IsOptional()
  @IsNumber()
  oldPrice?: number;

  @IsString()
  image!: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @IsBoolean()
  wholesaleEnabled?: boolean;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsArray()
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => VariantSettingDto)
  variantSettings?: VariantSettingDto[];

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
