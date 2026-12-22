/**
 * Endereço usado em pedido não é alterado nem apagado: a versão antiga fica
 * arquivada, ligada ao pedido, e some das listas do cliente. Sem migration, o
 * arquivamento é marcado no início do nome.
 */
export const ARCHIVED_ADDRESS_PREFIX = '[arquivado] ';

export const activeAddressFilter = {
  NOT: { name: { startsWith: ARCHIVED_ADDRESS_PREFIX } },
};

export function isArchivedAddress(name: string) {
  return name.startsWith(ARCHIVED_ADDRESS_PREFIX);
}

/** O marcador é reservado: não pode vir do cliente. */
export function cleanAddressName(name: string) {
  let clean = name;
  while (clean.startsWith(ARCHIVED_ADDRESS_PREFIX.trim())) {
    clean = clean.slice(ARCHIVED_ADDRESS_PREFIX.trim().length).trimStart();
  }
  return clean || 'Endereço';
}
