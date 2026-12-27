"use client";

import { ImageOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AccountChanged } from "@/lib/account";
import {
  fetchMyPhoto,
  orderCode,
  REJECTION_TEXT,
  withdrawPhoto,
  type MyPhoto,
} from "@/lib/community";
import { errorMessage, notify } from "@/store/toast";

const STATUS: Record<MyPhoto["status"], { label: string; tone: string }> = {
  PENDING: { label: "Em análise", tone: "text-[var(--gold-2)]" },
  APPROVED: { label: "Publicada", tone: "text-emerald-300" },
  REJECTED: { label: "Não aprovada", tone: "text-red-300" },
  REMOVED: { label: "Retirada", tone: "text-white/65" },
};

export default function MyLooks({
  customerId,
  photos,
  more,
  onMore,
  onChanged,
}: {
  customerId: string;
  photos: MyPhoto[];
  /** Existem fotos mais antigas para mostrar. */
  more: boolean;
  onMore: () => Promise<void>;
  onChanged: (photo: MyPhoto) => void;
}) {
  const [loading, setLoading] = useState(false);

  async function showMore() {
    if (loading) return;
    setLoading(true);
    await onMore();
    setLoading(false);
  }

  if (photos.length === 0) return null;
  return (
    <section aria-labelledby="meus-looks" className="mt-14 border-t border-white/10 pt-8">
      <h2 id="meus-looks" className="bs-display text-2xl md:text-3xl">
        Meus looks
      </h2>
      <ul className="mt-5 space-y-3">
        {photos.map((photo) => (
          <li key={photo.id}>
            <LookRow customerId={customerId} photo={photo} onChanged={onChanged} />
          </li>
        ))}
      </ul>
      {more && (
        <button
          type="button"
          onClick={() => void showMore()}
          disabled={loading}
          className="bs-btn bs-btn-secondary mt-5 w-full sm:w-auto"
        >
          {loading ? "Carregando..." : "Ver fotos mais antigas"}
        </button>
      )}
    </section>
  );
}

function LookRow({
  customerId,
  photo,
  onChanged,
}: {
  customerId: string;
  photo: MyPhoto;
  onChanged: (photo: MyPhoto) => void;
}) {
  /** A resposta pode chegar depois que a conta saiu da tela. */
  const shown = useRef(true);
  useEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
    };
  }, []);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const status = STATUS[photo.status];
  const removable = !photo.revoked && (photo.hasImage || photo.status === "APPROVED");
  const published = photo.status === "APPROVED";

  async function withdraw() {
    if (busy) return;
    setBusy(true);
    try {
      const updated = await withdrawPhoto(customerId, photo.id);
      if (!shown.current) return;
      notify.success("Autorização retirada. A foto não é mais exibida na loja.");
      onChanged(updated);
      setAsking(false);
    } catch (failure) {
      if (!shown.current || failure instanceof AccountChanged) return;
      notify.error(errorMessage(failure, "Não foi possível retirar a foto. Tente de novo."));
    } finally {
      setBusy(false);
    }
  }

  const detail =
    photo.status === "REJECTED"
      ? [REJECTION_TEXT[photo.rejectionReason ?? "other"] ?? REJECTION_TEXT.other, photo.moderationNote]
          .filter(Boolean)
          .join(" ")
      : photo.status === "REMOVED"
        ? photo.removedByStore
          ? ["A loja retirou esta foto da galeria.", photo.moderationNote].filter(Boolean).join(" ")
          : "Você retirou a autorização."
        : null;

  return (
    <article className="flex gap-4 rounded-2xl border border-white/10 bg-white/[0.02] p-3 sm:p-4">
      <PrivatePhoto customerId={customerId} id={photo.id} available={photo.hasImage} />
      <div className="min-w-0 flex-1">
        <p className={`text-sm font-medium ${status.tone}`}>{status.label}</p>
        <p className="mt-0.5 break-words text-sm text-white">{photo.product.name}</p>
        <p className="mt-0.5 text-xs text-white/65">
          Pedido {orderCode(photo.orderId)} · enviada em{" "}
          {new Date(photo.createdAt).toLocaleDateString("pt-BR")} ·{" "}
          {photo.publicName ? `como ${photo.publicName}` : "sem nome"}
          {photo.instagram && ` · @${photo.instagram}`}
        </p>
        {detail && <p className="mt-2 break-words text-sm text-white/75">{detail}</p>}

        {removable && !asking && (
          <button
            type="button"
            onClick={() => setAsking(true)}
            className="mt-1 min-h-11 text-sm text-white/70 underline underline-offset-4 hover:text-[var(--gold)]"
          >
            {published ? "Retirar da galeria" : "Apagar foto"}
          </button>
        )}
        {asking && (
          <div className="mt-3 text-sm">
            <p className="text-white/80">
              {published
                ? "A foto sai da loja agora e os arquivos são apagados. Para voltar, será preciso enviar de novo."
                : "A foto é apagada agora."}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={() => void withdraw()} disabled={busy} className="bs-btn bs-btn-primary !px-5">
                {busy ? "Retirando..." : published ? "Retirar" : "Apagar"}
              </button>
              <button type="button" onClick={() => setAsking(false)} disabled={busy} className="bs-btn bs-btn-secondary !px-5">
                Manter
              </button>
            </div>
          </div>
        )}
      </div>
    </article>
  );
}

/** A foto exige a sessão da cliente, então chega por uma leitura autenticada. */
function PrivatePhoto({
  customerId,
  id,
  available,
}: {
  customerId: string;
  id: string;
  available: boolean;
}) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!available) return;
    const request = new AbortController();
    let address: string | null = null;
    fetchMyPhoto(customerId, id, request.signal)
      .then((blob) => {
        if (request.signal.aborted) return;
        address = URL.createObjectURL(blob);
        setUrl(address);
      })
      .catch(() => undefined);
    return () => {
      request.abort();
      if (address) URL.revokeObjectURL(address);
      setUrl(null);
    };
  }, [customerId, id, available]);

  return (
    <span className="flex aspect-[4/5] w-20 shrink-0 items-center justify-center self-start overflow-hidden rounded-xl bg-white/5 text-white/35 sm:w-24">
      {url ? (
        // Endereço local de uma foto privada: não passa por nenhum cache.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="Foto enviada" className="h-full w-full object-cover" />
      ) : (
        !available && <ImageOff size={18} aria-hidden />
      )}
    </span>
  );
}
