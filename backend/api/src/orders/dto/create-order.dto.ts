import { Type } from 'class-transformer';
import {
  IsArray,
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
}
