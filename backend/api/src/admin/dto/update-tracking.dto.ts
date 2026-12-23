import { Transform } from 'class-transformer';
import { IsString, IsUrl, Matches, MaxLength, ValidateIf } from 'class-validator';

const trimmed = Transform(({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value,
);

/** Campo vazio limpa o dado. O link é informado pela loja; nada é consultado fora. */
export class UpdateTrackingDto {
  @trimmed
  @IsString()
  @MaxLength(60)
  carrier!: string;

  @trimmed
  @IsString()
  @MaxLength(60)
  @Matches(/^[A-Za-z0-9 ._-]*$/, { message: 'Código de rastreamento com caracteres inválidos.' })
  trackingCode!: string;

  @trimmed
  @ValidateIf((dto: UpdateTrackingDto) => dto.trackingUrl !== '')
  @IsUrl(
    { protocols: ['https'], require_protocol: true, disallow_auth: true },
    { message: 'Informe o link completo da transportadora, começando com https://' },
  )
  @MaxLength(500)
  trackingUrl!: string;
}
