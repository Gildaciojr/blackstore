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
import {
  INSTAGRAM_USER,
  MAX_NAME,
  PERSON_NAME,
  REJECTION_REASONS,
  type RejectionReason,
} from '../community.rules';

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

/** Campo vazio e ausente são a mesma coisa: sem a informação. */
const cleanName = (value: unknown) => {
  const text = cleanComment(value);
  return typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() || null : text;
};

/** Aceita com ou sem @. Endereços não são interpretados: a conferência seguinte os recusa. */
const cleanInstagram = (value: unknown) =>
  typeof value === 'string' ? value.trim().replace(/^@/, '').toLowerCase() || null : value;

class PhotoDetailsDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => cleanName(value))
  @MaxLength(MAX_NAME, { message: `O nome pode ter até ${MAX_NAME} letras.` })
  @Matches(PERSON_NAME, { message: 'Escreva só o nome, sem números, e-mail ou endereço.' })
  name?: string | null;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => cleanInstagram(value))
  @Matches(INSTAGRAM_USER, {
    message: 'Escreva só o usuário do Instagram, como @nome.sobrenome, sem endereço de site.',
  })
  instagram?: string | null;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (value === '' ? null : value))
  @IsString()
  @MaxLength(64)
  productId?: string | null;
}

/** Foto adicionada pelo painel. Em formulário com arquivo, tudo chega como texto. */
export class PublishPhotoDto extends PhotoDetailsDto {
  @IsUUID()
  submissionKey!: string;

  @Equals('true', { message: 'Confirme que a pessoa fotografada autorizou a publicação.' })
  consent!: string;

  @IsString()
  @MaxLength(40)
  consentVersion!: string;

  @IsIn(['true', 'false'])
  featured!: string;
}

/** Campo ausente fica como está; nulo ou vazio apaga a informação. */
export class EditPhotoDto extends PhotoDetailsDto {
  /** Versão do texto confirmado. Exigida para incluir ou trocar nome ou Instagram. */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  consentVersion?: string;
}

export class FeaturePhotoDto {
  @IsBoolean()
  featured!: boolean;
}

export class MovePhotoDto {
  @IsIn(['up', 'down', 'first'])
  direction!: 'up' | 'down' | 'first';
}

export class ShowPhotoDto {
  /** Foto que o painel avisou que sairia da Home; nula quando nenhuma sai. */
  @ValidateIf((dto: ShowPhotoDto) => dto.leaving !== null)
  @IsUUID()
  leaving!: string | null;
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
