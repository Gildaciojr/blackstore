import { privateMetadata } from "@/lib/seo";

export const metadata = privateMetadata("Entrar ou criar conta");

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
