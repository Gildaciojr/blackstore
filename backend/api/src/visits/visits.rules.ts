/** Regras da contagem de visitas, sem banco: definidas em um só lugar e testadas à parte. */

/** Sem atividade por este tempo, a próxima interação inicia outra visita. */
export const SESSION_IDLE_MINUTES = 30;
/** Nenhuma visita passa disto; as consultas por período dependem deste teto. */
export const SESSION_MAX_HOURS = 24;
/** Atividade recente que conta como "online agora". */
export const ONLINE_MINUTES = 5;
/** Cobre o gráfico de 90 dias e a comparação do mês com o anterior. */
export const RETENTION_DAYS = 100;
/** Avisos lembrados por visita para reconhecer uma repetição. */
export const REMEMBERED_EVENTS = 8;
/** Dia, semana e mês da loja, qualquer que seja o relógio do servidor. */
export const STORE_ZONE = 'America/Sao_Paulo';

export const DEVICES = ['MOBILE', 'DESKTOP', 'TABLET', 'OTHER'] as const;
export type VisitDevice = (typeof DEVICES)[number];

export const RANGES = ['today', '7d', '30d', 'month', '90d'] as const;
export type VisitRange = (typeof RANGES)[number];

/**
 * Robôs de busca, prévias de link, monitores e programas que se identificam. Os navegadores
 * internos do Instagram, do Facebook e do WhatsApp são pessoas e não entram aqui: as prévias
 * desses aplicativos usam nomes próprios. "Cubot" é uma marca de celular.
 */
const AUTOMATED =
  /(?<!cu)bot\b|crawl|spider|slurp|facebookexternalhit|facebookcatalog|meta-external|^whatsapp\/|telegrambot|embedly|preview|pinterest\/0|headless|phantomjs|puppeteer|playwright|selenium|lighthouse|pagespeed|pingdom|uptime|monitor|statuscake|site24x7|curl\/|wget\/|python-|okhttp|axios\/|node-fetch|^node$|undici|go-http|java\/|libwww|httpclient|postman|insomnia/i;

export const isAutomated = (userAgent: string | undefined) =>
  !userAgent?.trim() || AUTOMATED.test(userAgent);

/**
 * Classificação aproximada, feita na hora; o texto do navegador não é guardado. O iPad se
 * apresenta como um Mac, e só a tela de toque os separa.
 */
export function deviceOf(userAgent: string, touch: boolean): VisitDevice {
  if (/smart-?tv|appletv|googletv|hbbtv|\btv\b|playstation|xbox|nintendo/i.test(userAgent)) {
    return 'OTHER';
  }
  if (/ipad|tablet|playbook|silk/i.test(userAgent)) return 'TABLET';
  if (/android/i.test(userAgent)) return /mobile/i.test(userAgent) ? 'MOBILE' : 'TABLET';
  if (/iphone|ipod|mobi/i.test(userAgent)) return 'MOBILE';
  if (/macintosh/i.test(userAgent)) return touch ? 'TABLET' : 'DESKTOP';
  if (/windows nt|x11|cros|linux/i.test(userAgent)) return 'DESKTOP';
  return 'OTHER';
}

export const SOURCES = [
  'INSTAGRAM',
  'FACEBOOK',
  'GOOGLE',
  'WHATSAPP',
  'TIKTOK',
  'DIRECT',
  'OTHER',
] as const;
export type VisitSource = (typeof SOURCES)[number];
export type VisitMedium = 'PAID' | 'ORGANIC' | 'UNKNOWN';

/** Identificador de clique que só existe em anúncio. O da Meta não entra: aparece em link comum. */
export const AD_CLICKS = ['google', 'tiktok', 'microsoft'] as const;
export type AdClick = (typeof AD_CLICKS)[number];

/** Campanhas distintas guardadas ao mesmo tempo; o excesso é somado em "outras". */
export const MAX_CAMPAIGNS = 200;
export const OTHER_CAMPAIGNS = 'outras';

const UTM_SOURCES: Record<string, VisitSource> = {
  instagram: 'INSTAGRAM',
  ig: 'INSTAGRAM',
  facebook: 'FACEBOOK',
  fb: 'FACEBOOK',
  google: 'GOOGLE',
  whatsapp: 'WHATSAPP',
  wa: 'WHATSAPP',
  tiktok: 'TIKTOK',
  tt: 'TIKTOK',
};

const REFERRERS: [RegExp, VisitSource][] = [
  [/(^|\.)instagram\.com$|^com\.instagram\./, 'INSTAGRAM'],
  [/(^|\.)(facebook\.com|fb\.com|fb\.me)$|^com\.facebook\./, 'FACEBOOK'],
  [/(^|\.)google(\.com)?(\.[a-z]{2})?$|^com\.google\./, 'GOOGLE'],
  [/(^|\.)(whatsapp\.com|wa\.me)$|^com\.whatsapp/, 'WHATSAPP'],
  [/(^|\.)tiktok\.com$|^com\.zhiliaoapp\./, 'TIKTOK'],
];

const PAID_MEDIA =
  /^(cpc|ppc|cpm|cpv|paid|pago|ads?|display|paid[_-]?(social|search)|social[_-]?paid)$/;
const ORGANIC_MEDIA = /^(organic|organico|social|referral|bio|link)$/;

/** Nome de campanha em formato fechado. E-mail ou número longo (telefone, CPF) é descartado. */
export function campaignOf(value: string | undefined): string | null {
  if (!value || value.includes('@') || /\d{7,}/.test(value.replace(/[\s().+_/-]/g, '')))
    return null;
  const name = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return name || null;
}

export type Arrival = {
  entry: boolean;
  referrer?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  click?: AdClick;
};

export type Origin = { source: VisitSource; medium: VisitMedium; campaign: string | null };

/**
 * Origem de uma visita nova. Só um acesso vindo de fora informa a origem; uma visita que começa
 * numa página já aberta fica como desconhecida, e nada é deduzido além do que chegou.
 */
export function originOf(arrival: Arrival): Origin {
  if (!arrival.entry) return { source: 'OTHER', medium: 'UNKNOWN', campaign: null };
  const tagged = arrival.utmSource?.trim().toLowerCase();
  const medium = arrival.utmMedium?.trim().toLowerCase() ?? '';
  const referrer = arrival.referrer?.toLowerCase();
  let source: VisitSource;
  if (tagged) source = Object.hasOwn(UTM_SOURCES, tagged) ? UTM_SOURCES[tagged] : 'OTHER';
  else if (arrival.click === 'google') source = 'GOOGLE';
  else if (arrival.click === 'tiktok') source = 'TIKTOK';
  else if (referrer) source = REFERRERS.find(([host]) => host.test(referrer))?.[1] ?? 'OTHER';
  else source = arrival.click || medium || arrival.utmCampaign ? 'OTHER' : 'DIRECT';
  return {
    source,
    medium:
      arrival.click || PAID_MEDIA.test(medium)
        ? 'PAID'
        : ORGANIC_MEDIA.test(medium)
          ? 'ORGANIC'
          : 'UNKNOWN',
    campaign: campaignOf(arrival.utmCampaign),
  };
}
