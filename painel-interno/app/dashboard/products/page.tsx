import { Suspense } from "react";
import { RowsSkeleton } from "@/components/ui/states";
import ProductCenter from "./components/ProductCenter";

export default function ProductsPage() {
  return (
    <Suspense fallback={<RowsSkeleton rows={8} height={76} />}>
      <ProductCenter />
    </Suspense>
  );
}
