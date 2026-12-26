/**
 * Preços em massa fica desligado: a API grava um produto por vez e não confere o preço-base
 * quando só um tamanho muda, então o painel não consegue garantir o resultado de um lote.
 * A implementação continua em `components/BulkPrices.tsx`.
 */
export const BULK_PRICES_ENABLED: boolean = false;
