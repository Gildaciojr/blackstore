/** Servidor SMTP descartável, somente para testes: guarda as mensagens em memória. */
import { readFileSync } from 'fs';
import { createServer as createPlainServer, type AddressInfo, type Socket } from 'net';
import { createServer as createTlsServer } from 'tls';

export type CapturedMail = { to: string[]; data: string };

export async function startFakeSmtp(options: { cert?: string; key?: string }) {
  const mails: CapturedMail[] = [];
  const commands: string[] = [];
  const sockets = new Set<Socket>();
  const behaviour = { rejectRecipients: false, silent: false };

  const session = (socket: Socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => undefined);
    let buffer = '';
    let receiving = false;
    let to: string[] = [];
    const reply = (line: string) => socket.write(`${line}\r\n`);
    if (!behaviour.silent) reply('220 teste');
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      for (;;) {
        if (receiving) {
          const end = buffer.indexOf('\r\n.\r\n');
          if (end < 0) return;
          mails.push({ to, data: buffer.slice(0, end) });
          buffer = buffer.slice(end + 5);
          receiving = false;
          to = [];
          reply('250 ok');
          continue;
        }
        const end = buffer.indexOf('\r\n');
        if (end < 0) return;
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        commands.push(line.split(' ')[0].toUpperCase());
        if (/^EHLO/i.test(line)) reply('250-teste\r\n250 AUTH PLAIN');
        else if (/^AUTH/i.test(line)) reply('235 ok');
        else if (/^RCPT/i.test(line)) {
          if (behaviour.rejectRecipients) reply('550 recusado');
          else {
            to.push(/<([^>]*)>/.exec(line)?.[1] ?? '');
            reply('250 ok');
          }
        } else if (/^DATA/i.test(line)) {
          receiving = true;
          reply('354 envie');
        } else if (/^QUIT/i.test(line)) socket.end('221 ate\r\n');
        else if (/^STARTTLS/i.test(line)) reply('502 sem suporte');
        else reply('250 ok');
      }
    });
  };

  const server =
    options.cert && options.key
      ? createTlsServer(
          { cert: readFileSync(options.cert), key: readFileSync(options.key) },
          session,
        )
      : createPlainServer(session);
  server.on('tlsClientError', () => undefined);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  return {
    port: (server.address() as AddressInfo).port,
    mails,
    commands,
    behaviour,
    close: () =>
      new Promise<void>((resolve) => {
        for (const socket of sockets) socket.destroy();
        server.close(() => resolve());
      }),
  };
}
