import { registerDecorator, type ValidationOptions } from 'class-validator';

/** O bcrypt ignora tudo depois de 72 bytes; acentos e emojis ocupam mais de um. */
export const BCRYPT_MAX_BYTES = 72;

export function MaxPasswordBytes(options?: ValidationOptions) {
  return (target: object, propertyName: string) =>
    registerDecorator({
      name: 'maxPasswordBytes',
      target: target.constructor,
      propertyName,
      options: {
        message: 'A senha é longa demais. Use até 72 caracteres, menos se tiver acentos ou emojis.',
        ...options,
      },
      validator: {
        validate: (value: unknown) =>
          typeof value === 'string' && Buffer.byteLength(value, 'utf8') <= BCRYPT_MAX_BYTES,
      },
    });
}
