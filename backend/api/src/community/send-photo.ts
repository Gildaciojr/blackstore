import type { Response } from 'express';

/** Só a loja e o painel, no mesmo domínio, podem exibir a foto. */
export function sendPhoto(response: Response, bytes: Buffer) {
  response.set({
    'Content-Type': 'image/webp',
    'Content-Disposition': 'inline',
    'Cross-Origin-Resource-Policy': 'same-site',
  });
  response.end(bytes);
}
