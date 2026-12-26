"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { notify } from "@/components/ui/feedback";
import PageHeader from "@/components/ui/PageHeader";
import { LoadError } from "@/components/ui/states";
import Thumb from "@/components/ui/Thumb";
import { apiFetch } from "@/lib/api";
import { useResource } from "@/lib/resource";

type Product = {
  id: string;
  name: string;
  image: string;
};

type RankingItem = {
  position: number;
  productId: string;
};

type WeeklyBestSellerResponse = {
  id: string;
  position: number;
  productId: string;
};

export default function WeeklyBestSellersPage() {
  const catalog = useResource<Product[]>("/products");
  const products = catalog.data ?? [];
  const [ranking, setRanking] = useState<RankingItem[]>([
    { position: 1, productId: "" },
    { position: 2, productId: "" },
    { position: 3, productId: "" },
    { position: 4, productId: "" },
  ]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // carregar ranking atual
  useEffect(() => {
    async function loadRanking() {
      try {
        const data = await apiFetch<WeeklyBestSellerResponse[]>(
          "/weekly-best-sellers",
        );

        if (!data || data.length === 0) return;

        const formatted = data.map((item) => ({
          position: item.position,
          productId: item.productId,
        }));

        setRanking(formatted);
      } catch {
        setError("Não foi possível ler o ranking atual. Recarregue antes de salvar.");
      }
    }

    loadRanking();
  }, []);

  // alterar seleção
  function handleChange(position: number, productId: string) {
    setRanking((prev) =>
      prev.map((item) =>
        item.position === position ? { ...item, productId } : item,
      ),
    );
  }

  // salvar ranking
  async function handleSave() {
    if (loading) return;
    setLoading(true);
    setError(null);

    try {
      const hasEmpty = ranking.some((r) => !r.productId);

      if (hasEmpty) {
        setError("Preencha todas as posições.");
        return;
      }

      const ids = ranking.map((r) => r.productId);
      const unique = new Set(ids);

      if (unique.size !== 4) {
        setError("O mesmo produto não pode aparecer em duas posições.");
        return;
      }

      const payload = ranking.map((item, index) => ({
        productId: item.productId,
        position: index + 1,
      }));

      const response = await apiFetch<{ count: number }>(
        "/weekly-best-sellers",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        },
      );

      if (!response || typeof response.count !== "number") {
        throw new Error("Resposta inválida");
      }

      notify("Ranking salvo.");
    } catch (err) {
      console.error(err);
      setError("Não foi possível salvar o ranking. Tente de novo.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="max-w-2xl space-y-5">
      <PageHeader title="Mais vendidos da semana" />

      {catalog.error && (
        <LoadError message={catalog.error} onRetry={() => void catalog.refresh()} />
      )}

      <ol className="card divide-y divide-[var(--line)]">
        {ranking.map((item) => {
          const product = products.find((p) => p.id === item.productId);
          return (
            <li key={item.position} className="flex items-center gap-3 p-3 sm:gap-4 sm:px-5">
              <span className="w-5 shrink-0 text-center font-semibold tabular-nums text-[var(--gold)]">
                {item.position}
              </span>
              <Thumb src={product?.image ?? ""} size={96} className="h-14 w-12" />
              <select
                aria-label={`Produto na posição ${item.position}`}
                value={item.productId}
                onChange={(e) => handleChange(item.position, e.target.value)}
                className="input min-w-0"
              >
                <option value="">Selecione um produto</option>

                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </li>
          );
        })}
      </ol>

      {error && (
        <p role="alert" className="text-sm text-red-300">
          {error}
        </p>
      )}

      <button type="button" onClick={handleSave} disabled={loading} className="btn btn-primary">
        {loading && <Loader2 size={16} aria-hidden className="animate-spin" />}
        {loading ? "Salvando..." : "Salvar ranking"}
      </button>
    </section>
  );
}
