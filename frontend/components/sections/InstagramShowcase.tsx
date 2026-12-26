"use client";

import Image from "next/image";
import { Instagram, ArrowRight } from "lucide-react";
import { STORE_WHATSAPP_URL } from "@/lib/whatsapp";
import { STORE_IMAGES } from "@/lib/storeImages";

const posts = [
  { id: 1, image: STORE_IMAGES.product3, handle: "@cliente.um" },
  { id: 2, image: STORE_IMAGES.product4, handle: "@cliente.dois" },
  { id: 3, image: STORE_IMAGES.product5, handle: "@cliente.tres" },
  { id: 4, image: STORE_IMAGES.product3, handle: "@cliente.quatro" },
  { id: 5, image: STORE_IMAGES.product4, handle: "@cliente.cinco" },
  { id: 6, image: STORE_IMAGES.product5, handle: "@cliente.seis" },
];

export default function InstagramShowcase() {
  return (
    <section className="py-10 md:py-16 overflow-hidden">
      <div className="max-w-[1500px] mx-auto px-4 sm:px-6 md:px-8 lg:px-10">

        {/* HEADER */}
        <div className="mb-8 text-center md:mb-12">
          <p className="text-[11px] font-semibold uppercase text-[var(--gold)]">Comunidade</p>
          <h2 className="bs-heading mt-1">
            <span className="block">Quem veste Blackstore,</span>
            <span className="block text-[var(--gold)]">vive o estilo</span>
          </h2>

          <p className="mt-3 text-white/70 max-w-xl mx-auto text-sm md:text-base leading-relaxed">
            Junte-se à nossa comunidade e mostre seu look.
            Marque <span className="text-white font-medium">@blackstoreloja1</span> e apareça aqui.
          </p>
        </div>

        {/* GRID DE POSTS */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 md:gap-5">
          {posts.map((post) => (
            <a
              key={post.id}
              href="https://instagram.com/blackstoreloja1"
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Ver post de ${post.handle} no Instagram`}
              className="
                relative
                aspect-square
                overflow-hidden
                rounded-2xl
                bg-[#17171a]
                group
                block
                border border-white/5
                hover:border-[var(--gold)]/40
                transition-all duration-500
              "
            >
              <Image
                src={post.image}
                alt="Look de cliente Blackstore"
                fill
                sizes="(max-width: 767px) calc(50vw - 22px), (max-width: 1023px) 31vw, 230px"
                className="
                  object-cover
                  transition-transform
                  duration-700
                  ease-out
                  group-hover:scale-105
                "
              />

              {/* OVERLAY COM GRADIENTE SUAVE */}
              <div
                className="
                  absolute inset-0
                  bg-gradient-to-t from-black/80 via-black/40 to-transparent
                  opacity-0
                  group-hover:opacity-100
                  transition-opacity
                  duration-300
                  flex flex-col items-center justify-end
                  p-4 text-center
                "
              >
                <Instagram size={20} className="text-[var(--gold)] mb-2 transform translate-y-2 group-hover:translate-y-0 transition-transform duration-300" />
                <span className="text-[11px] tracking-[0.25em] uppercase text-white/70 font-medium">
                  {post.handle}
                </span>
                <span className="text-xs uppercase tracking-[0.18em] text-white font-semibold mt-1">
                  Ver look
                </span>
              </div>
            </a>
          ))}
        </div>

        {/* CTAS / BOTÕES */}
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row md:mt-10">
          <a
            href="https://instagram.com/blackstoreloja1"
            target="_blank"
            rel="noopener noreferrer"
            className="bs-btn bs-btn-secondary w-full sm:w-auto"
          >
            <Instagram size={16} />
            Marcar no Instagram
          </a>

          <a
            href={STORE_WHATSAPP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="bs-btn bs-btn-primary w-full sm:w-auto"
          >
            Montar meu look
            <ArrowRight size={16} />
          </a>
        </div>

        {/* MICRO COPY FINAL */}
        <p className="mt-6 text-center text-white/60 text-xs tracking-wider">
          Inspire-se em quem já vive o estilo Blackstore.
        </p>

      </div>
    </section>
  );
}