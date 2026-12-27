"use client";

import Link from "next/link";
import { useState } from "react";
import { BadgeCheck, CircleAlert } from "lucide-react";
import { orderStatusLabel } from "@/app/dashboard/orders/status";
import Dialog from "@/components/ui/Dialog";
import Thumb from "@/components/ui/Thumb";
import { type CommunityPhoto, customerName, day, REJECTION_REASONS } from "../community";
import PrivatePhoto from "./PrivatePhoto";

export type Moderation = {
  action: "approve" | "reject" | "remove";
  reason?: string;
  note?: string;
};

type Props = {
  photo: CommunityPhoto;
  busy: boolean;
  onClose: () => void;
  onModerate: (moderation: Moderation) => void;
};

/** A decisão é sempre tomada com a foto grande e a compra à vista. */
export default function PhotoDetails({ photo, busy, onClose, onModerate }: Props) {
  const [step, setStep] = useState<"view" | "reject" | "remove">("view");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const pending = photo.status === "PENDING";

  function confirm() {
    if (step === "reject" && !reason) {
      setError("Escolha o motivo da recusa.");
      return;
    }
    setError(null);
    onModerate(
      step === "reject"
        ? { action: "reject", reason, note: note.trim() || undefined }
        : { action: "remove", note: note.trim() || undefined },
    );
  }

  const footer =
    step !== "view" ? (
      <>
        <button type="button" disabled={busy} onClick={() => setStep("view")} className="btn">
          Voltar
        </button>
        <button type="button" disabled={busy} onClick={confirm} className="btn btn-danger">
          {busy ? "Salvando..." : step === "reject" ? "Confirmar recusa" : "Confirmar retirada"}
        </button>
      </>
    ) : pending ? (
      <>
        <button type="button" disabled={busy} onClick={() => setStep("reject")} className="btn btn-danger">
          Recusar
        </button>
        <button
          type="button"
          disabled={busy || !photo.verified}
          onClick={() => onModerate({ action: "approve" })}
          className="btn btn-primary"
        >
          {busy ? "Salvando..." : "Aprovar e publicar"}
        </button>
      </>
    ) : photo.status === "APPROVED" ? (
      <button type="button" disabled={busy} onClick={() => setStep("remove")} className="btn btn-danger">
        Retirar da galeria
      </button>
    ) : undefined;

  const facts: [string, React.ReactNode][] = [
    ["Cliente", customerName(photo)],
    [
      "Pedido",
      <Link
        key="pedido"
        href={`/dashboard/orders?pedido=${photo.order.id}`}
        className="underline underline-offset-4 hover:text-[var(--gold-2)]"
      >
        #{photo.order.id.slice(0, 8)}, {day(photo.order.createdAt)}
      </Link>,
    ],
    ["Situação do pedido", orderStatusLabel(photo.order.status)],
    ["Nome na galeria", photo.publicName ?? "Sem nome"],
    [
      "Autorização",
      photo.consentRevokedAt
        ? `Retirada em ${day(photo.consentRevokedAt)}`
        : `Dada em ${day(photo.consentAt)} (texto ${photo.consentVersion})`,
    ],
    ["Enviada em", day(photo.createdAt)],
    ...(photo.rejectionReason
      ? ([["Motivo da recusa", REJECTION_REASONS[photo.rejectionReason]]] as [string, string][])
      : []),
    ...(photo.moderationNote
      ? ([["Mensagem à cliente", photo.moderationNote]] as [string, string][])
      : []),
  ];

  return (
    <Dialog open onClose={onClose} title="Foto da cliente" footer={footer} width="sm:max-w-4xl">
      <div className="grid gap-5 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] md:gap-7">
        <PrivatePhoto
          key={photo.id}
          id={photo.id}
          size="large"
          alt={`Foto enviada por ${customerName(photo)}`}
          available={photo.hasImage}
          className="h-[min(55dvh,34rem)] w-full rounded-xl"
        />
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            <Thumb src={photo.product.image} size={96} className="aspect-[4/5] w-16" />
            <div className="min-w-0 text-sm">
              <p className="break-words font-medium">{photo.product.name}</p>
              <p className="mt-0.5 text-[var(--muted2)]">
                {[photo.size && `Tamanho ${photo.size}`, !photo.product.active && "Fora da loja"]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
          </div>
          <p
            className={`mt-4 flex items-start gap-2 text-sm ${photo.verified ? "text-emerald-300" : "text-yellow-300"}`}
          >
            {photo.verified ? (
              <BadgeCheck size={17} aria-hidden className="mt-0.5 shrink-0" />
            ) : (
              <CircleAlert size={17} aria-hidden className="mt-0.5 shrink-0" />
            )}
            {photo.verified
              ? "Compra paga e entregue. Confira se a peça da foto é esta."
              : "O pedido não está mais como pago e entregue. A foto não aparece na loja."}
          </p>

          {step === "view" ? (
            <dl className="mt-4 divide-y divide-[var(--line)] text-sm">
              {facts.map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4 py-2.5">
                  <dt className="shrink-0 text-[var(--muted2)]">{label}</dt>
                  <dd className="min-w-0 break-words text-right">{value}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <div className="mt-5 space-y-4">
              {step === "reject" ? (
                <label className="block">
                  <span className="label">Motivo da recusa</span>
                  <select
                    value={reason}
                    onChange={(event) => {
                      setReason(event.target.value);
                      setError(null);
                    }}
                    aria-invalid={error ? true : undefined}
                    className="input"
                  >
                    <option value="">Escolha</option>
                    {Object.entries(REJECTION_REASONS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <p className="text-sm text-[var(--muted)]">
                  A foto deixa de aparecer na loja agora. Para voltar, a cliente precisa enviar de novo.
                </p>
              )}
              <label className="block">
                <span className="label">Mensagem à cliente (opcional)</span>
                <textarea
                  value={note}
                  maxLength={300}
                  rows={3}
                  onChange={(event) => setNote(event.target.value)}
                  className="input"
                />
                <span className="hint block">Ela lê este texto em Meus looks.</span>
              </label>
              {error && (
                <p role="alert" className="field-error">
                  {error}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </Dialog>
  );
}
