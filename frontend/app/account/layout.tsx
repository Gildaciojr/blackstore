import { privateMetadata } from "@/lib/seo";

export const metadata = privateMetadata("Minha conta");

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
