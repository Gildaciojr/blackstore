import { Type } from 'class-transformer';
import { SalesChannel } from '@prisma/client';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';

/** O que o cliente via na tela ao finalizar. */
export class ExpectedItemDto {
  @IsUUID()
  productId!: string;

  @IsOptional()
  @IsUUID()
  variantId?: string;

  @IsInt()
  @Min(1)
  quantity!: number;

  @IsOptional()
  @IsEnum(SalesChannel)
  channel?: SalesChannel;
}

export class CreateOrderDto {
  @IsUUID()
  checkoutKey!: string;

  @IsUUID()
  customerId!: string;

  @IsUUID()
  addressId!: string;

  @IsNumber()
  @Min(0)
  shippingPrice!: number;

  @IsString()
  shippingMethod!: string;

  @IsString()
  shippingName!: string;

  @IsString()
  shippingDeadline!: string;

  @IsOptional()
  @IsString()
  couponCode?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ExpectedItemDto)
  expectedItems?: ExpectedItemDto[];

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  expectedTotal?: number;

  /** Prazo de preparação que o cliente leu antes de finalizar. */
  @IsOptional()
  @IsInt()
  expectedPreparationMinDays?: number;

  @IsOptional()
  @IsInt()
  expectedPreparationMaxDays?: number;
}
