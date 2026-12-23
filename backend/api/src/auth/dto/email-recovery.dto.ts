import { IsEmail, IsString, Matches, MaxLength } from 'class-validator';

export class RequestEmailCodeDto {
  @IsEmail()
  @MaxLength(254)
  email!: string;
}

export class VerifyEmailCodeDto extends RequestEmailCodeDto {
  @IsString()
  @Matches(/^\d{8}$/, { message: 'Informe os oito dígitos do código.' })
  code!: string;
}
