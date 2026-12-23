import { Transform } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

export const COMMENT_LIMIT = 1000;

export const MODERATION_REASONS = [
  'offensive',
  'personal-data',
  'spam',
  'off-topic',
  'illegal',
] as const;

/** Remove caracteres de controle e de direção; o texto é sempre exibido como texto puro. */
export function cleanComment(value: unknown) {
  if (typeof value !== 'string') return value;
  return (
    value
      .replace(/\r\n?/g, '\n')
      // Os caracteres de controle são exatamente o que se quer remover.
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b\u202a-\u202e\u2066-\u2069]/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  );
}

export class SaveReviewDto {
  @IsInt()
  @Min(1)
  @Max(5)
  rating!: number;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => cleanComment(value))
  @IsString()
  @MaxLength(COMMENT_LIMIT)
  comment?: string;
}

/** Ocultar exige motivo de conteúdo e justificativa. A nota não é motivo. */
export class ModerateReviewDto {
  @IsIn(['hide', 'restore'])
  action!: 'hide' | 'restore';

  @ValidateIf((dto: ModerateReviewDto) => dto.action === 'hide')
  @IsIn(MODERATION_REASONS)
  reason?: (typeof MODERATION_REASONS)[number];

  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(500)
  note!: string;
}
