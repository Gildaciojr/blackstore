import { IsEmail, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { MaxPasswordBytes } from './password-bytes';

export class RedeemRecoveryCodeDto {
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @MaxLength(64)
  code!: string;
}

export class ResetPasswordDto {
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{43}$/, { message: 'Link inválido ou expirado.' })
  token!: string;

  /** Mesma regra do cadastro: mínimo de 6 caracteres e até 72 bytes. */
  @IsString()
  @MinLength(6)
  @MaxPasswordBytes()
  password!: string;
}

export class CreateRecoveryCodeDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  currentPassword!: string;
}
