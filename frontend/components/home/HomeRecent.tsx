"use client";

import dynamic from "next/dynamic";
import { useNearViewport } from "@/hooks/useNearViewport";

/** Depende do histórico do aparelho: só é carregado quando o cliente chega perto. */
const RecentlyViewed = dynamic(() => import("@/components/product/RecentlyViewed"), {
  ssr: false,
});

export default function HomeRecent() {
  const [anchor, near] = useNearViewport<HTMLDivElement>("300px");

  return (
    <div ref={anchor} className="mx-auto min-h-px w-full min-w-0 max-w-7xl px-4 sm:px-6 md:px-8">
      {near && <RecentlyViewed minimum={2} />}
    </div>
  );
}
