import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { brl } from "@/lib/format";
import { priceRange } from "@/lib/commerce";
import type { Product } from "@/lib/parseProduct";
import { resolveImage } from "@/lib/resolveImage";

export default function ProductRail({
  title,
  products,
  action,
}: {
  title: string;
  products: Product[];
  action?: ReactNode;
}) {
  if (products.length === 0) return null;

  return (
    <section aria-label={title} className="border-t border-white/10 py-8">
      <div className="mb-4 flex min-h-11 flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-light uppercase tracking-[0.2em]">{title}</h2>
        {action}
      </div>
      <ul className="scrollbar-hide -mx-4 flex snap-x gap-3 overflow-x-auto px-4 sm:mx-0 sm:px-0 md:gap-5">
        {products.map((item) => (
          <li key={item.id} className="w-36 shrink-0 snap-start md:w-52">
            <Link href={`/product/${item.slug}`} className="group block">
              <span className="relative block aspect-[3/4] overflow-hidden rounded-xl bg-white/5">
                <Image
                  src={resolveImage(item.image)}
                  alt=""
                  fill
                  sizes="(max-width: 768px) 144px, 208px"
                  className="object-cover transition-transform duration-500 group-hover:scale-105"
                />
              </span>
              <span className="mt-2 block line-clamp-2 text-xs text-white/85 group-hover:text-[var(--gold)]">
                {item.name}
              </span>
              <span className="block text-sm font-semibold text-[var(--gold)]">
                {priceRange(item).varies && (
                  <span className="mr-1 text-[11px] font-normal text-white/60">a partir de</span>
                )}
                {brl(priceRange(item).min)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
