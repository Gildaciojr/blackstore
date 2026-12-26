import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    // Quase todas as fotos do catálogo têm até 1200 px de largura. Os tamanhos 1200, 2048
    // e 3840 repetiam o mesmo arquivo, cada um com um processamento a mais no servidor.
    deviceSizes: [640, 750, 828, 1080, 1920],
    // 480 atende os cartões em telas de densidade 2, que antes baixavam 640.
    imageSizes: [32, 48, 64, 96, 128, 256, 384, 480],
    // 30 dias no aparelho e no servidor (o padrão era 4 horas). É seguro porque trocar uma
    // foto muda o endereço dela: a enviada pelo painel recebe um nome novo, e as fixas da
    // loja levam o conteúdo no endereço (lib/storeImages.ts).
    minimumCacheTTL: 60 * 60 * 24 * 30,
    remotePatterns: [
      // DEV LOCAL
      {
        protocol: "http",
        hostname: "localhost",
        port: "4000",
        pathname: "/uploads/**",
      },

      // PRODUÇÃO (CRÍTICO)
      {
        protocol: "https",
        hostname: "api.blackstore.cloud",
        pathname: "/uploads/**",
      },
    ],
  },
};

export default nextConfig;