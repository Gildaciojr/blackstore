import {
  Boxes,
  ClipboardList,
  Flame,
  FolderTree,
  Images,
  Layers,
  LayoutDashboard,
  LayoutTemplate,
  type LucideIcon,
  MessageSquareText,
  PackageOpen,
  Shirt,
  Tags,
  TicketPercent,
  Truck,
  Users,
  Warehouse,
} from "lucide-react";
import { BULK_PRICES_ENABLED } from "@/app/dashboard/products/features";

export type NavEntry = { href: string; label: string; icon: LucideIcon };

/** Somente módulos que existem. */
export const NAVIGATION: { title: string | null; items: NavEntry[] }[] = [
  {
    title: null,
    items: [{ href: "/dashboard", label: "Visão geral", icon: LayoutDashboard }],
  },
  {
    title: "Vendas",
    items: [
      { href: "/dashboard/orders", label: "Pedidos", icon: ClipboardList },
      { href: "/dashboard/customers", label: "Clientes", icon: Users },
      { href: "/dashboard/coupons", label: "Cupons", icon: TicketPercent },
      { href: "/dashboard/reviews", label: "Avaliações", icon: MessageSquareText },
    ],
  },
  {
    title: "Catálogo",
    items: [
      { href: "/dashboard/products", label: "Produtos", icon: Shirt },
      { href: "/dashboard/products/collections", label: "Coleções", icon: Layers },
      { href: "/dashboard/products?estoque=sem", label: "Sem estoque", icon: Warehouse },
      ...(BULK_PRICES_ENABLED
        ? [{ href: "/dashboard/products/prices", label: "Preços em massa", icon: Tags }]
        : []),
      { href: "/dashboard/categories", label: "Categorias", icon: FolderTree },
    ],
  },
  {
    title: "Atacado e fornecimento",
    items: [{ href: "/dashboard/supply", label: "Fornecimento", icon: PackageOpen }],
  },
  {
    title: "Vitrine",
    items: [
      { href: "/dashboard/home-sections", label: "Curadoria da home", icon: LayoutTemplate },
      { href: "/dashboard/weekly-best-sellers", label: "Mais vendidos", icon: Flame },
      { href: "/dashboard/community", label: "Comunidade", icon: Images },
    ],
  },
  {
    title: "Configurações",
    items: [
      { href: "/dashboard/commerce", label: "Atacado e encomenda", icon: Boxes },
      { href: "/dashboard/shipping", label: "Fretes", icon: Truck },
    ],
  },
];

/** O item mais específico vence; a edição de um produto continua marcando Produtos. */
export function currentHref(pathname: string, search: string): string | undefined {
  const items = NAVIGATION.flatMap((group) => group.items.map((item) => item.href));
  const exact = items.find((href) => href.includes("?") && href === `${pathname}${search}`);
  if (exact) return exact;
  return items
    .filter(
      (href) =>
        !href.includes("?") &&
        (pathname === href || (href !== "/dashboard" && pathname.startsWith(`${href}/`))),
    )
    .sort((a, b) => b.length - a.length)[0];
}
