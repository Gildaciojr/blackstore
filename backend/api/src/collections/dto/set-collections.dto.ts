import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

/** Seleção completa de uma coleção. */
export class SetCollectionProductsDto {
  /** Versão lida pelo painel antes da edição. */
  @IsInt()
  @Min(0)
  version!: number;

  @IsArray()
  @ArrayMaxSize(5000)
  @ArrayUnique({ message: 'Há produtos repetidos na seleção' })
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(64, { each: true })
  productIds!: string[];
}

/** Coleções de um único produto. */
export class SetProductCollectionsDto {
  @IsArray()
  @ArrayMaxSize(50)
  @ArrayUnique({ message: 'Há coleções repetidas na seleção' })
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(64, { each: true })
  collectionIds!: string[];

  /** Coleções lidas pelo painel antes da edição. */
  @IsArray()
  @ArrayMaxSize(50)
  @ArrayUnique({ message: 'Há coleções repetidas na leitura anterior' })
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(64, { each: true })
  expectedCollectionIds!: string[];
}
