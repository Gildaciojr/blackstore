"use client";

import { ArrowDown, ArrowUp, ArrowUpToLine, Star } from "lucide-react";
import { type CommunityPhoto, day, inStore, ORIGIN, personName, REJECTION_REASONS } from "../community";
import PrivatePhoto from "./PrivatePhoto";

export type Direction = "up" | "down" | "first";

type Props = {
  photo: CommunityPhoto;
  /** Lugar na galeria; só existe para as publicadas. */
  place?: number;
  edges: { first: boolean; last: boolean };
  busy: boolean;
  onOpen: () => void;
  onFeature: () => void;
  onMove: (direction: Direction) => void;
};

export default function PhotoCard({ photo, place, edges, busy, onOpen, onFeature, onMove }: Props) {
  const published = photo.status === "APPROVED";
  const detail =
    photo.status === "REJECTED"
      ? REJECTION_REASONS[photo.rejectionReason ?? "other"]
      : photo.status === "REMOVED"
        ? photo.removedBy === "customer"
          ? "Pela cliente"
          : photo.consentRevokedAt
            ? "Autorização retirada"
            : "Pela loja"
        : null;

  return (
    <li className="card flex flex-col overflow-hidden">
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Abrir foto de ${personName(photo)}${photo.product ? `, ${photo.product.name}` : ""}`}
        className="relative block w-full"
      >
        <PrivatePhoto
          id={photo.id}
          size="small"
          alt=""
          available={photo.hasImage}
          className="aspect-[4/5] w-full"
        />
        {published && (
          <span className="absolute left-2 top-2 rounded-md bg-black/75 px-2 py-0.5 text-xs font-semibold tabular-nums">
            {place}º
          </span>
        )}
        {published && !inStore(photo) && (
          <span className="absolute inset-x-0 bottom-0 bg-black/80 px-2 py-1.5 text-xs text-yellow-300">
            Fora da loja: o pedido mudou
          </span>
        )}
        {published && inStore(photo) && !photo.onHome && (
          <span className="absolute inset-x-0 bottom-0 bg-black/80 px-2 py-1.5 text-xs text-yellow-300">
            Fora da Home
          </span>
        )}
      </button>
      <div className="flex flex-1 flex-col gap-0.5 p-3 text-sm">
        <p className="truncate font-medium">{personName(photo)}</p>
        {photo.instagram && <p className="truncate text-[var(--muted)]">@{photo.instagram}</p>}
        <p className="line-clamp-2 text-[var(--muted)]">{photo.product?.name ?? "Sem produto"}</p>
        <p className={`text-xs ${photo.origin === "ADMIN" ? "text-[var(--gold-2)]" : "text-[var(--muted2)]"}`}>
          {ORIGIN[photo.origin]}
        </p>
        <p className="mt-auto text-xs text-[var(--muted2)]">
          {detail && `${detail} · `}
          {day(photo.removedAt ?? photo.publishedAt ?? photo.moderatedAt ?? photo.createdAt)}
        </p>
      </div>
      {published && (
        <div className="flex justify-between border-t border-[var(--line)] px-1 py-1">
          <button
            type="button"
            disabled={busy}
            aria-pressed={photo.featured}
            aria-label={photo.featured ? "Tirar o destaque" : "Destacar"}
            title={photo.featured ? "Tirar o destaque" : "Destacar"}
            onClick={onFeature}
            className={`icon-btn ${photo.featured ? "!text-[var(--gold)]" : ""}`}
          >
            <Star size={17} aria-hidden fill={photo.featured ? "currentColor" : "none"} />
          </button>
          <span className="flex">
            {(
              [
                ["first", "Levar para o início", ArrowUpToLine, edges.first],
                ["up", "Mover para antes", ArrowUp, edges.first],
                ["down", "Mover para depois", ArrowDown, edges.last],
              ] as const
            ).map(([direction, label, Icon, blocked]) => (
              <button
                key={direction}
                type="button"
                disabled={busy || blocked}
                aria-label={label}
                title={label}
                onClick={() => onMove(direction)}
                className="icon-btn max-sm:!w-10"
              >
                <Icon size={17} aria-hidden />
              </button>
            ))}
          </span>
        </div>
      )}
    </li>
  );
}
