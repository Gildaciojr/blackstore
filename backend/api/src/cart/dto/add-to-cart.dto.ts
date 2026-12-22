import { ProductSize } from '@prisma/client';
import { IsEnum, IsInt, IsOptional, IsUUID, Min } from 'class-validator';

export class AddToCartDto {
  @IsUUID()
  productId!: string;

  @IsInt()
  @Min(1)
  quantity!: number;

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
  targetQuantity?: number;
}
