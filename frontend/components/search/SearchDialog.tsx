"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import Modal from "@/components/ui/Modal";
import { apiFetch } from "@/lib/api";
import { normalizeText } from "@/lib/catalog";
import { brl } from "@/lib/format";
import { parseProduct, type Product } from "@/lib/parseProduct";
import { resolveImage } from "@/lib/resolveImage";

const FRESH_MS = 60_000;
let cached: { at: number; products: Product[] } | null = null;

async function loadProducts(): Promise<Product[]> {
  if (cached && Date.now() - cached.at < FRESH_MS) return cached.products;
  const data = await apiFetch<unknown>("/products");
  if (!Array.isArray(data)) throw new Error("Resposta inválida");
  const products = data.flatMap((item: unknown) => parseProduct(item) ?? []);
  cached = { at: Date.now(), products };
  return products;
}

/** Busca com sugestões sobre o mesmo catálogo da loja. */
export default function SearchDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [products, setProducts] = useState<Product[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    loadProducts()
      .then((data) => active && setProducts(data))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, []);

  const words = normalizeText(query).split(/\s+/).filter(Boolean);
  const matches =
    words.length === 0
      ? []
      : (products ?? []).filter((product) => {
          const text = normalizeText(`${product.name} ${product.description ?? ""}`);
          return words.every((word) => text.includes(word));
        });

  return (
    <Modal title="Buscar" variant="top" onClose={onClose}>
      <form
        role="search"
        className="relative px-4 py-3"
        onSubmit={(event) => {
          event.preventDefault();
          onClose();
          router.push(query.trim() ? `/catalog?q=${encodeURIComponent(query.trim())}` : "/catalog");
        }}
      >
        <Search size={17} className="pointer-events-none absolute left-8 top-1/2 -translate-y-1/2 text-white/60" />
        <input
          type="search"
          autoFocus
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label="O que você procura?"
          placeholder="O que você procura?"
          enterKeyHint="search"
          className="h-12 w-full rounded-full border border-white/15 bg-black pl-11 pr-4 text-base text-white placeholder:text-white/45 focus:border-[var(--gold)]"
        />
      </form>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4">
        <p aria-live="polite" className="pb-2 text-xs text-white/60">
          {failed
            ? "Não foi possível buscar agora. Toque em buscar para abrir o catálogo."
            : words.length === 0
              ? "Digite o nome de uma peça."
              : products === null
                ? "Buscando..."
                : matches.length === 0
                  ? "Nenhum produto encontrado."
                  : `${matches.length} ${matches.length === 1 ? "produto" : "produtos"}`}
        </p>
        <ul aria-label="Sugestões" className="divide-y divide-white/10">
          {matches.slice(0, 6).map((product) => (
            <li key={product.id}>
              <Link
                href={`/product/${product.slug}`}
                onClick={onClose}
                className="flex items-center gap-3 py-2 hover:text-[var(--gold)]"
              >
                <span className="relative h-16 w-12 shrink-0 overflow-hidden rounded-md bg-white/5">
                  <Image src={resolveImage(product.image)} alt="" fill sizes="48px" className="object-cover" />
                </span>
                <span className="min-w-0 flex-1 break-words text-sm">{product.name}</span>
                <span className="shrink-0 text-sm font-semibold text-[var(--gold)]">{brl(product.price)}</span>
              </Link>
            </li>
          ))}
        </ul>
        {matches.length > 6 && (
          <Link
            href={`/catalog?q=${encodeURIComponent(query.trim())}`}
            onClick={onClose}
            className="bs-btn bs-btn-secondary mt-3 w-full"
          >
            Ver todos os resultados
          </Link>
        )}
      </div>
    </Modal>
  );
}
