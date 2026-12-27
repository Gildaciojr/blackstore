/**
 * Coleções comerciais da loja. Quais produtos entram em cada uma é escolha do
 * administrador, gravada na API; aqui ficam só o nome e o endereço.
 */
export type StoreCollection = { slug: string; name: string };

export const COLLECTIONS: readonly StoreCollection[] = [
  { slug: "conjunto-de-calcas", name: "Conjunto de calças" },
  { slug: "conjunto-de-shorts", name: "Conjunto de shorts" },
  { slug: "macacao", name: "Macacão" },
];

export const findCollection = (slug: string | null | undefined) =>
  COLLECTIONS.find((collection) => collection.slug === slug);

export const collectionHref = (slug: string) => `/catalog?colecao=${slug}`;
