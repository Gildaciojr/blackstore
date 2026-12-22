import { privateMetadata } from "@/lib/seo";

export const metadata = privateMetadata("Pedido confirmado");

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
