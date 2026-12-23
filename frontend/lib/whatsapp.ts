/** WhatsApp oficial já publicado na loja. */
export const STORE_WHATSAPP_URL = "https://wa.me/5562994694804";

export const whatsappLink = (message: string) =>
  `${STORE_WHATSAPP_URL}?text=${encodeURIComponent(message)}`;
