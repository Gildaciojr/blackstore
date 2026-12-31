import { Equals, IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { AD_CLICKS, RANGES, type AdClick, type VisitRange } from './visits.rules';

/**
 * Tudo o que a loja informa sobre um acesso. Horário, totais e aparelho são decididos aqui, e
 * qualquer campo a mais é recusado. Chega como formulário: os valores são texto.
 */
export class RecordVisitDto {
  /** Código deste aviso: repetido, não conta de novo. */
  @IsUUID('4')
  event!: string;

  /** `view`: página aberta. `pulse`: a pessoa continua usando a página. */
  @IsIn(['view', 'pulse'])
  kind!: 'view' | 'pulse';

  /** Código aleatório do navegador. Ausente quando a pessoa não aceita ou não permite. */
  @IsOptional()
  @IsUUID('4')
  visitor?: string;

  /** Primeira página de um acesso vindo de fora da loja. */
  @IsOptional()
  @Equals('true')
  entry?: string;

  /** Tela de toque: separa o iPad do Mac. */
  @IsOptional()
  @Equals('true')
  touch?: string;

  /** Só o nome do site de origem, sem caminho nem parâmetros. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  ref?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  source?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  medium?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  campaign?: string;

  /** Havia identificador de clique de anúncio. O identificador em si não é enviado. */
  @IsOptional()
  @IsIn(AD_CLICKS)
  ad?: AdClick;
}

export class VisitSeriesDto {
  @IsIn(RANGES)
  range!: VisitRange;
}
