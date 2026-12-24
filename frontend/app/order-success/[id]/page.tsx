"use client";

import { brl } from "@/lib/format";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { apiFetch } from "@/lib/api";
import PreparationNotice from "@/components/commerce/PreparationNotice";
import Image from "next/image";
import Link from "next/link";
import { CheckCircle, Clock, XCircle } from "lucide-react";

type OrderItem = {
  id: string;
  quantity: number;
  price: number;
  channel?: string;
  product: {
    id: string;
    name: string;
    image: string;
  };
};

type Order = {
  id: string;
  total: number;
  status: string;
  createdAt: string;
  preparationMinDays?: number | null;
  preparationMaxDays?: number | null;
  items: OrderItem[];
};

function resolveImage(url: string) {
  if (!url) return "/images/placeholder.png";
  if (url.startsWith("http")) return url;
  if (url.startsWith("/images")) return url;
  return `${process.env.NEXT_PUBLIC_API_URL}${url}`;
}

const statusMap: Record<string, string> = {
  PENDING: "Aguardando Pagamento",
  PAID: "Pagamento Aprovado",
  SHIPPED: "Enviado",
  DELIVERED: "Entregue",
  CANCELED: "Cancelado",
};

/** A tela só chama de confirmado o que de fato foi pago. */
function summaryFor(status: string) {
  const normalized = status.toUpperCase();

  if (["PAID", "SHIPPED", "DELIVERED"].includes(normalized)) {
    return {
      state: "paid" as const,
      title: "Pedido confirmado",
      text: "Recebemos o seu pagamento. Acompanhe as próximas etapas em Meus pedidos.",
      totalLabel: "Total pago",
    };
  }

  if (normalized === "CANCELED" || normalized === "CANCELLED") {
    return {
      state: "canceled" as const,
      title: "Pedido cancelado",
      text: "Este pedido foi cancelado e não será enviado. Em caso de dúvida, fale com a nossa equipe pelo WhatsApp.",
      totalLabel: "Total do pedido",
    };
  }

  return {
    state: "pending" as const,
    title: "Aguardando pagamento",
    text: "Seu pedido foi criado, mas o pagamento ainda não foi confirmado.",
    totalLabel: "Total a pagar",
  };
}

export default function OrderSuccessPage() {
  const params = useParams<{ id: string }>();
  const orderId = params.id;

  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!orderId) return;

    async function loadOrder() {
      try {
        const data = await apiFetch<Order>(`/orders/order/${orderId}`);

        setOrder({
          ...data,
          items: (data.items ?? []).map((item: OrderItem) => ({
            ...item,
            product: {
              ...item.product,
              image: resolveImage(item.product?.image),
            },
          })),
        });
      } catch (err) {
        console.error("Erro ao carregar pedido:", err);
      } finally {
        setLoading(false);
      }
    }

    void loadOrder();
  }, [orderId]);

  if (loading) {
    return (
      <section className="min-h-screen flex flex-col items-center justify-center pt-20 px-6">
        <div className="w-8 h-8 border-2 border-[var(--gold)] border-t-transparent rounded-full animate-spin mb-4"></div>
        <p className="text-white/60 text-xs tracking-widest uppercase">
          Localizando pedido...
        </p>
      </section>
    );
  }

  if (!order) {
    return (
      <section className="min-h-screen flex flex-col items-center justify-center pt-20 px-6 text-center">
        <h1 className="bs-heading mb-4">
          Pedido não encontrado
        </h1>
        <p className="text-white/60 mb-8 max-w-md">
          Não conseguimos carregar este pedido agora. Antes de comprar de novo,
          confira em Minha conta &gt; Pedidos.
        </p>
        <Link
          href="/catalog"
          className="px-8 py-3 rounded-full bg-[var(--gold)] text-black text-xs tracking-[0.18em] uppercase transition hover:scale-105"
        >
          Voltar à Loja
        </Link>
      </section>
    );
  }

  const statusLabel =
    statusMap[(order.status || "").toUpperCase()] ||
    order.status ||
    "Processando";

  const summary = summaryFor(order.status || "");
  const StatusIcon =
    summary.state === "paid" ? CheckCircle : summary.state === "canceled" ? XCircle : Clock;

  return (
    <section className="max-w-3xl mx-auto px-6 md:px-8 pt-6 md:pt-10 pb-24 min-h-screen">
      {/* HEADER DE SUCESSO */}
      <div className="flex flex-col items-start md:items-center text-left md:text-center mb-12">
        <StatusIcon
          aria-hidden
          className={`w-16 h-16 mb-6 ${summary.state === "canceled" ? "text-red-400" : "text-[var(--gold)]"}`}
        />
        <p className="text-white/65 uppercase text-[11px] md:text-xs tracking-[0.18em] mb-4">
          Pedido nº {order.id.split("-")[0]}
        </p>

        <h1 className="bs-heading mb-4">
          {summary.title}
        </h1>

        <p className="text-white/60 max-w-xl text-sm md:text-base leading-relaxed">
          {summary.text}
        </p>
      </div>

      {/* STATUS PILL */}
      <div className="mb-12 p-6 rounded-2xl border border-[var(--gold)]/30 bg-[var(--gold)]/5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <p className="text-[11px] uppercase tracking-widest text-white/65 mb-1">
            Status atual
          </p>
          <p className="text-[var(--gold)] font-medium tracking-wide">
            {statusLabel}
          </p>
        </div>
        <div className="text-left md:text-right">
          <p className="text-[11px] uppercase tracking-widest text-white/65 mb-1">
            Data do Pedido
          </p>
          <p className="text-white/80 text-sm">
            {new Date(order.createdAt).toLocaleDateString("pt-BR")}
          </p>
        </div>
      </div>

      {/* ITENS */}
      <div className="space-y-6 bg-white/[0.02] border border-white/10 p-6 md:p-8 rounded-2xl">
        <h2 className="text-xs uppercase tracking-widest text-white/70 mb-6 border-b border-white/10 pb-4">
          Resumo dos Itens
        </h2>

        {(order.items ?? []).map((item: OrderItem) => (
          <div
            key={item.id}
            className="flex gap-4 md:gap-6 pb-6 border-b border-white/5 last:border-0 last:pb-0"
          >
            <div className="relative w-20 md:w-24 aspect-[3/4] overflow-hidden rounded-xl bg-black">
              <Image
                src={item.product?.image || "/images/placeholder.png"}
                alt={item.product?.name || "Produto"}
                fill
                className="object-cover"
              />
            </div>

            <div className="flex-1 flex flex-col justify-center">
              <h3 className="uppercase tracking-widest text-[11px] md:text-xs text-white/90">
                {item.product?.name || "Produto"}
              </h3>

              <p className="text-white/65 mt-1 text-[11px] uppercase tracking-widest">
                Qtd: {item.quantity}
                {item.channel === "WHOLESALE" && " · Atacado"}
              </p>

              <p className="text-[var(--gold)] mt-3 text-sm md:text-base font-medium">
                {brl(item.price * item.quantity)}
              </p>
            </div>
          </div>
        ))}

        {/* TOTAL */}
        <div className="border-t border-white/10 mt-4 pt-6 flex justify-between items-center text-lg">
          <span className="text-sm uppercase tracking-widest text-white/70">
            {summary.totalLabel}
          </span>
          <span className="text-[var(--gold)] font-semibold text-xl">
            {brl(order.total)}
          </span>
        </div>
      </div>

      {summary.state !== "canceled" && (
        <PreparationNotice
          className="mt-6"
          days={
            order.preparationMinDays && order.preparationMaxDays
              ? { min: order.preparationMinDays, max: order.preparationMaxDays }
              : null
          }
        />
      )}

      {summary.state === "pending" && (
        <div className="mt-8 text-center">
          <Link
            href={`/payment/${order.id}`}
            className="inline-flex min-h-12 w-full md:w-auto items-center justify-center rounded-full bg-[var(--gold)] px-8 text-xs font-semibold uppercase tracking-[0.25em] text-black"
          >
            Pagar ou acompanhar pagamento
          </Link>
        </div>
      )}

      {/* AÇÕES (Mobile Friendly) */}
      <div className="mt-12 flex flex-col md:flex-row gap-4 md:justify-center">
        <Link
          href={`/account/orders`}
          className="
            w-full md:w-auto
            px-8 py-4 rounded-full 
            border border-white/20 bg-black
            text-center text-xs tracking-[0.18em] uppercase text-white/90
            hover:border-[var(--gold)] transition
          "
        >
          Meus pedidos
        </Link>

        <Link
          href="/catalog"
          className="
            w-full md:w-auto
            px-8 py-4 rounded-full
            bg-[var(--gold)] text-black
            text-center text-xs tracking-[0.18em] uppercase font-medium
            hover:scale-105 active:scale-[0.98] transition
          "
        >
          Continuar comprando
        </Link>
      </div>
    </section>
  );
}
