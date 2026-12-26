"use client";

import Link from "next/link";
import { Tags } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/states";
import BulkPrices from "../components/BulkPrices";
import { BULK_PRICES_ENABLED } from "../features";
import { LIST_PATH } from "../session";

export default function BulkPricesPage() {
  if (BULK_PRICES_ENABLED) return <BulkPrices />;
  return (
    <section className="space-y-5">
      <PageHeader title="Preços em massa" />
      <EmptyState icon={Tags} title="Temporariamente indisponível">
        <p>Por enquanto, altere os preços na edição de cada produto ou na edição rápida.</p>
        <Link href={LIST_PATH} className="btn mt-4">
          Ir para produtos
        </Link>
      </EmptyState>
    </section>
  );
}
