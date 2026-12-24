/** Identificação e canais oficiais da loja (o link do WhatsApp fica em `lib/whatsapp`). */
export const STORE_NAME = "BLACKSTORE";
export const STORE_CNPJ = "52.820.702/0001-15";
export const STORE_SITE = "https://blackstore.cloud";
export const STORE_TAGLINE = `${STORE_NAME} — Moda e estilo, com atendimento online pelos nossos canais oficiais.`;
export const STORE_EMAIL = "lojablackstore2023@gmail.com";
export const STORE_WHATSAPP_DISPLAY = "+55 62 99469-4804";

export const mailtoLink = (subject: string, body?: string) =>
  `mailto:${STORE_EMAIL}?subject=${encodeURIComponent(subject)}` +
  (body ? `&body=${encodeURIComponent(body)}` : "");
