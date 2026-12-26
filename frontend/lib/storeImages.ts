/// <reference types="next/image-types/global" />
/**
 * Fotos fixas da loja (public/images). Importadas, elas ganham um endereço que muda junto
 * com o conteúdo: trocar o arquivo mantendo o nome aparece para todos na publicação
 * seguinte, mesmo com as fotos guardadas por 30 dias no aparelho e no servidor.
 */
import hero from "@/public/images/hero.jpg";
import logo from "@/public/images/logo-v2.png";
import product3 from "@/public/images/product-3.jpg";
import product4 from "@/public/images/product-4.jpg";
import product5 from "@/public/images/product-5.jpg";
import product6 from "@/public/images/product-6.jpg";

export const STORE_IMAGES = {
  hero: hero.src,
  logo: logo.src,
  product3: product3.src,
  product4: product4.src,
  product5: product5.src,
  product6: product6.src,
} as const;
