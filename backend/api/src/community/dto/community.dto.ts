import { Transform, Type } from 'class-transformer';
import {
  Equals,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { cleanComment } from '../../reviews/reviews.dto';
import { REJECTION_REASONS, type RejectionReason } from '../community.rules';

/** Campos que acompanham o arquivo. Em formulário com arquivo, tudo chega como texto. */
export class SubmitPhotoDto {
  @IsUUID()
  submissionKey!: string;

  @Equals('true', { message: 'É preciso autorizar a publicação para enviar a foto.' })
  consent!: string;

  @IsString()
  @MaxLength(40)
  consentVersion!: string;

  /** "true" mostra o primeiro nome; "false" publica de forma anônima. */
  @IsIn(['true', 'false'])
  showName!: string;
}

/** Continuação de uma lista: `after` é o último registro já recebido. */
export class MyPhotosDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  after?: string;
}

export class MyItemsDto extends MyPhotosDto {
  /** Começo do número do pedido, como aparece em Meus pedidos. */
  @IsOptional()
  @Matches(/^[0-9a-f-]{8,36}$/i, { message: 'Confira o código da compra.' })
  code?: string;
}

export const MODERATION_ACTIONS = ['approve', 'reject', 'remove'] as const;

export class ModeratePhotoDto {
  @IsIn(MODERATION_ACTIONS)
  action!: (typeof MODERATION_ACTIONS)[number];

  @ValidateIf((dto: ModeratePhotoDto) => dto.action === 'reject')
  @IsIn(REJECTION_REASONS, { message: 'Escolha o motivo da recusa.' })
  reason?: RejectionReason;

  /** A cliente lê este texto na área dela. */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => cleanComment(value))
  @IsString()
  @MaxLength(300)
  note?: string;
}

export class FeaturePhotoDto {
  @IsBoolean()
  featured!: boolean;
}

export class MovePhotoDto {
  @IsIn(['up', 'down', 'first'])
  direction!: 'up' | 'down' | 'first';
}

export class CommunitySettingsDto {
  @IsBoolean()
  enabled!: boolean;
}

export class ListPhotosDto {
  @IsIn(['PENDING', 'APPROVED', 'REJECTED', 'REMOVED'])
  status!: 'PENDING' | 'APPROVED' | 'REJECTED' | 'REMOVED';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  page?: number;
}
