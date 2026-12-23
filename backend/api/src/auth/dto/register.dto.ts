import { IsEmail, IsOptional, IsString, MinLength } from 'class-validator';
import { MaxPasswordBytes } from './password-bytes';

export class RegisterDto {
  @IsString()
  name!: string;

  @IsString()
  surname!: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(6)
  @MaxPasswordBytes()
  password!: string;
}
