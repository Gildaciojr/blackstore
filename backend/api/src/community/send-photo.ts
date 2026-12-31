import type { Response } from 'express';

/**
 * Só a loja e o painel, no mesmo domínio, podem exibir a foto. Vale também para o 304: o
 * navegador aplica à cópia guardada os cabeçalhos da resposta que a confirma, e o padrão do
 * Helmet (`same-origin`) faria a loja, em outro subdomínio, perder a foto que já tinha.
 */
function allowDisplay(response: Response) {
  response.set('Cross-Origin-Resource-Policy', 'same-site');
}

export function sendPhoto(response: Response, bytes: Buffer) {
  allowDisplay(response);
  response.set({ 'Content-Type': 'image/webp', 'Content-Disposition': 'inline' });
  response.end(bytes);
}

/** A cópia que o navegador guardou continua valendo. */
export function confirmPhoto(response: Response) {
  allowDisplay(response);
  response.status(304).end();
}
