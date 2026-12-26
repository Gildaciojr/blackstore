import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    // O painel só usa miniaturas: um conjunto pequeno de tamanhos poupa o servidor.
    deviceSizes: [640, 1080],
    imageSizes: [96, 192, 320],
    // Uma foto enviada pelo painel recebe sempre um nome novo.
    minimumCacheTTL: 60 * 60 * 24 * 30,
    remotePatterns: [
      { protocol: "http", hostname: "localhost", port: "4000", pathname: "/uploads/**" },
      { protocol: "https", hostname: "api.blackstore.cloud", pathname: "/uploads/**" },
    ],
  },
};

export default nextConfig;
