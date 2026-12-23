/** Mesmas regras da API: mínimo de 6 caracteres e até 72 bytes (limite do bcrypt). */
export const passwordTooLong = (password: string) => new TextEncoder().encode(password).length > 72;

export const PASSWORD_TOO_LONG =
  "A senha é longa demais. Use até 72 caracteres, menos se tiver acentos ou emojis.";
