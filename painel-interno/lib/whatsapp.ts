/** Abre a conversa com o cliente. Nada é enviado sem a pessoa apertar enviar. */

/** Telefone brasileiro com DDD, em formato internacional; `null` quando não dá para usar. */
export function normalizePhone(phone?: string | null): string | null {
  const digits = (phone ?? "").replace(/\D/g, "").replace(/^0+/, "");
  const national =
    (digits.length === 12 || digits.length === 13) && digits.startsWith("55")
      ? digits.slice(2)
      : digits;
  // DDD de 11 a 99 seguido de 8 ou 9 dígitos.
  return /^[1-9][1-9]\d{8,9}$/.test(national) ? `55${national}` : null;
}

export function customerWhatsAppLink(
  customer: { name: string; phone?: string | null },
  orderId: string,
): string | null {
  const phone = normalizePhone(customer.phone);
  if (!phone) return null;
  const message = `Olá, ${customer.name.trim()}! Aqui é da BLACKSTORE. Estamos preparando seu pedido #${orderId.slice(0, 8)} e gostaríamos de conversar com você sobre uma das peças escolhidas.`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}
