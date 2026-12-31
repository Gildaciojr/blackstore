import { describe, expect, it } from '@jest/globals';
import { deviceOf, isAutomated } from './visits.rules';
import { campaignOf, originOf } from './visits.rules';

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-A155M) AppleWebKit/537.36 (KHTML, like Gecko)';
const MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';

describe('quem conta como visita', () => {
  it.each([
    [
      'Instagram no iPhone',
      `${IPHONE} Mobile/22B83 Instagram 357.0.0.30.112 (iPhone15,2; iOS 18_1)`,
    ],
    [
      'Facebook no iPhone',
      `${IPHONE} Mobile/22B83 [FBAN/FBIOS;FBAV/490.0.0.44.103;FBDV/iPhone15,2]`,
    ],
    [
      'Instagram no Android',
      `${ANDROID} Version/4.0 Chrome/130.0 Mobile Safari/537.36 Instagram 356`,
    ],
    [
      'Facebook no Android',
      `${ANDROID} Chrome/130.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/489.0]`,
    ],
    ['WhatsApp no Android', `${ANDROID} Chrome/130.0 Mobile Safari/537.36 WhatsApp/2.24`],
    [
      'celular da marca Cubot',
      'Mozilla/5.0 (Linux; Android 13; CUBOT P80) Chrome/130.0 Mobile Safari/537.36',
    ],
    ['Safari no Mac', MAC],
  ])('%s é uma pessoa', (_, userAgent) => {
    expect(isAutomated(userAgent)).toBe(false);
  });

  it.each([
    undefined,
    '',
    'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
    'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
    'meta-externalagent/1.1',
    'WhatsApp/2.23.20.0 A',
    'TelegramBot (like TwitterBot)',
    'Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/130.0 Safari/537.36',
    'Mozilla/5.0 (compatible; UptimeRobot/2.0; http://www.uptimerobot.com/)',
    'curl/8.5.0',
    'python-requests/2.32',
    'node',
  ])('%s não conta', (userAgent) => {
    expect(isAutomated(userAgent)).toBe(true);
  });
});

describe('tipo de aparelho', () => {
  it.each([
    [`${IPHONE} Mobile/15E148 Safari/604.1`, true, 'MOBILE'],
    [`${ANDROID} Chrome/130.0 Mobile Safari/537.36`, true, 'MOBILE'],
    ['Mozilla/5.0 (Linux; Android 13; SM-X200) Chrome/130.0 Safari/537.36', true, 'TABLET'],
    ['Mozilla/5.0 (iPad; CPU OS 12_5 like Mac OS X) Mobile/15E148', true, 'TABLET'],
    [MAC, true, 'TABLET'],
    [MAC, false, 'DESKTOP'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0 Safari/537.36', true, 'DESKTOP'],
    ['Mozilla/5.0 (X11; Linux x86_64) Firefox/132.0', false, 'DESKTOP'],
    ['Mozilla/5.0 (SMART-TV; Linux; Tizen 7.0) SamsungBrowser/5.0', false, 'OTHER'],
    ['Algo desconhecido', false, 'OTHER'],
  ] as const)('%s, toque %s: %s', (userAgent, touch, device) => {
    expect(deviceOf(userAgent, touch)).toBe(device);
  });
});

describe('origem de uma visita', () => {
  const from = (arrival: Partial<Parameters<typeof originOf>[0]>) =>
    originOf({ entry: true, ...arrival });

  it.each([
    [{}, 'DIRECT', 'UNKNOWN'],
    [{ referrer: 'l.instagram.com' }, 'INSTAGRAM', 'UNKNOWN'],
    [{ referrer: 'com.instagram.android' }, 'INSTAGRAM', 'UNKNOWN'],
    [{ referrer: 'm.facebook.com' }, 'FACEBOOK', 'UNKNOWN'],
    [{ referrer: 'www.google.com.br' }, 'GOOGLE', 'UNKNOWN'],
    [{ referrer: 'api.whatsapp.com' }, 'WHATSAPP', 'UNKNOWN'],
    [{ referrer: 'www.tiktok.com' }, 'TIKTOK', 'UNKNOWN'],
    [{ referrer: 'google.exemplo.com' }, 'OTHER', 'UNKNOWN'],
    [{ referrer: 'notinstagram.com' }, 'OTHER', 'UNKNOWN'],
    [{ utmSource: 'IG', utmMedium: 'Paid' }, 'INSTAGRAM', 'PAID'],
    [{ utmSource: 'instagram', utmMedium: 'bio' }, 'INSTAGRAM', 'ORGANIC'],
    [{ utmSource: 'constructor' }, 'OTHER', 'UNKNOWN'],
    [{ click: 'google' as const }, 'GOOGLE', 'PAID'],
    [{ click: 'tiktok' as const }, 'TIKTOK', 'PAID'],
    [{ utmCampaign: 'natal' }, 'OTHER', 'UNKNOWN'],
  ])('%j', (arrival, source, medium) => {
    expect(from(arrival)).toMatchObject({ source, medium });
  });

  it('sem chegada de fora não há origem, mesmo com marcas', () => {
    expect(originOf({ entry: false, utmSource: 'ig', utmCampaign: 'x' })).toEqual({
      source: 'OTHER',
      medium: 'UNKNOWN',
      campaign: null,
    });
  });

  it.each([
    ['Verão / Feminino', 'verao_feminino'],
    ['maria@exemplo.com', null],
    ['11 99999-8888', null],
    ['123.456.789-00', null],
    ['120210000000000000', null],
    ["'); DROP TABLE", 'drop_table'],
    ['___', null],
    ['a'.repeat(80), 'a'.repeat(40)],
  ])('campanha %j', (value, expected) => {
    expect(campaignOf(value)).toBe(expected);
  });
});
