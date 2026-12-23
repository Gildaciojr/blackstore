import { describe, expect, it } from '@jest/globals';
import { parseTrustedProxies } from './trusted-proxies';

describe('TRUSTED_PROXIES', () => {
  it('não confia em ninguém por padrão', () => {
    expect(parseTrustedProxies(undefined)).toEqual([]);
    expect(parseTrustedProxies(' , ')).toEqual([]);
  });

  it('aceita endereços e faixas explícitas', () => {
    expect(parseTrustedProxies('172.18.0.1, 10.0.0.0/8')).toEqual(['172.18.0.1', '10.0.0.0/8']);
  });

  it('recusa confiar em todos os endereços', () => {
    expect(() => parseTrustedProxies('0.0.0.0/0')).toThrow();
    expect(() => parseTrustedProxies('::/0')).toThrow();
  });
});
