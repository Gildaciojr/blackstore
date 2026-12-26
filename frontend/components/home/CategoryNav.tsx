import Image from "next/image";
import Link from "next/link";
import type { Category } from "@/lib/homeData";
import type { Product } from "@/lib/parseProduct";
import { resolveImage } from "@/lib/resolveImage";

/** Atalhos para as categorias, ilustrados com fotos de produtos de cada uma. */
export default function CategoryNav({
  categories,
  covers,
  products,
}: {
  categories: Category[];
  covers: Record<string, string>;
  products: Product[];
}) {
  // Cartões com foto só fazem sentido para escolher entre duas ou mais categorias.
  const showTiles = categories.length > 1;
  const shortcuts = [
    ...(categories.length === 1
      ? [{ href: `/catalog?categoria=${categories[0].slug}`, label: categories[0].name }]
      : []),
    { href: "/catalog?ordem=novidades", label: "Novidades" },
    { href: "/catalog?filter=mais-vendidos", label: "Mais vendidos" },
    { href: "#promocao", label: "Promoção" },
  ];

  return (
    <nav aria-label="Categorias e coleções" className="mx-auto w-full max-w-[1500px] px-4 pt-6 sm:px-6 md:px-8 md:pt-10 lg:px-10">
      {showTiles && (
        <ul className="scrollbar-hide -mx-4 flex snap-x gap-3 overflow-x-auto px-4 sm:mx-0 sm:px-0 md:grid md:grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] md:gap-5">
          {categories.map((category) => {
            const cover =
              covers[category.id] ??
              products.find((product) => product.categoryId === category.id)?.image;
            return (
              <li key={category.id} className="w-[42%] shrink-0 snap-start sm:w-48 md:w-auto">
                <Link
                  href={`/catalog?categoria=${category.slug}`}
                  className="group relative flex aspect-[4/5] items-end overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-[#1a1408] to-[#0b0b0d] md:aspect-[4/3]"
                >
                  {cover && (
                    <Image
                      src={resolveImage(cover)}
                      alt=""
                      fill
                      sizes="(max-width: 639px) 42vw, (max-width: 767px) 192px, 33vw"
                      className="object-cover object-[center_20%] transition-transform duration-700 group-hover:scale-105"
                    />
                  )}
                  <span className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />
                  <span className="relative p-4 text-sm uppercase tracking-[0.22em] text-white group-hover:text-[var(--gold)]">
                    {category.name}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <ul className={`flex flex-wrap gap-2 ${showTiles ? "mt-4" : "md:justify-center"}`}>
        {shortcuts.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              className="flex min-h-11 items-center rounded-full border border-white/15 px-4 text-xs uppercase tracking-[0.14em] text-white/85 hover:border-[var(--gold)] hover:text-[var(--gold)]"
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
