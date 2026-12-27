"use client";

import { useRef, useState } from "react";
import { ExternalLink, Images, Plus } from "lucide-react";
import { isUnknown } from "@/app/dashboard/products/outcome";
import { ask, notify, notifyError } from "@/components/ui/feedback";
import PageHeader from "@/components/ui/PageHeader";
import Pagination from "@/components/ui/Pagination";
import { EmptyState, LoadError } from "@/components/ui/states";
import Switch from "@/components/ui/Switch";
import { apiFetch } from "@/lib/api";
import { refreshResource, useResource } from "@/lib/resource";
import {
  type CommunityPhoto,
  day,
  leavingText,
  megabytes,
  type PhotoPage,
  type PhotoStatus,
  photosPath,
  type Summary,
  SUMMARY,
  TABS,
} from "./community";
import PhotoCard from "./components/PhotoCard";
import PhotoDetails, { type Moderation } from "./components/PhotoDetails";
import PhotoForm from "./components/PhotoForm";

const STORE_URL = process.env.NEXT_PUBLIC_STORE_URL || "https://blackstore.cloud";

const DONE: Record<Moderation["action"], string> = {
  approve: "Foto publicada na galeria.",
  reject: "Foto recusada.",
  remove: "Foto retirada da galeria.",
};

export default function CommunityPage() {
  const [status, setStatus] = useState<PhotoStatus>("PENDING");
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  /** Formulário aberto: uma foto nova ou os dados de uma já publicada. */
  const [form, setForm] = useState<"new" | CommunityPhoto | null>(null);
  const [busy, setBusy] = useState(false);
  /** Trava imediata: o segundo clique chega antes de o botão aparecer desligado. */
  const running = useRef(false);

  const summary = useResource<Summary>(SUMMARY);
  const photos = useResource<PhotoPage>(photosPath(status, page));
  const items = photos.data?.items ?? [];
  const opened = items.find((photo) => photo.id === openId);
  const pages = photos.data?.pages ?? 0;
  // A última foto da página saiu: mostra a página anterior.
  if (photos.data && page > 1 && page > pages) setPage(Math.max(1, pages));

  const reload = () => Promise.all([summary.refresh(), photos.refresh()]);

  /** Uma gravação por vez; depois dela, ou da dúvida, a tela mostra o que está gravado. */
  async function run(path: string, options: { method: string; body: object }, done: string | null) {
    if (running.current) return false;
    running.current = true;
    setBusy(true);
    try {
      await apiFetch<unknown>(path, { method: options.method, body: JSON.stringify(options.body) });
      if (done) notify(done);
      return true;
    } catch (failure) {
      if (isUnknown(failure)) {
        notify("A resposta não chegou. Confira a situação atual da foto antes de repetir.", false);
      } else {
        notifyError(failure, "Não foi possível salvar.");
      }
      return false;
    } finally {
      await reload();
      running.current = false;
      setBusy(false);
    }
  }

  async function moderate(photo: CommunityPhoto, moderation: Moderation) {
    const place = items.indexOf(photo);
    const next = photo.status === "PENDING" ? (items[place + 1] ?? items[place - 1]) : undefined;
    const saved = await run(
      `/admin/community/photos/${photo.id}/moderation`,
      { method: "POST", body: moderation },
      DONE[moderation.action],
    );
    // Na fila, segue direto para a próxima foto.
    if (saved) setOpenId(next?.id ?? null);
  }

  /** A autorização foi retirada fora do site: apaga a foto na hora. */
  async function revoke(photo: CommunityPhoto) {
    const saved = await run(
      `/admin/community/photos/${photo.id}/revocation`,
      { method: "POST", body: {} },
      "Autorização retirada. A foto foi apagada.",
    );
    if (saved) setOpenId(null);
  }

  /** Nunca tira uma foto da Home sem dizer qual e receber a confirmação. */
  async function show(id: string, title: string) {
    const home = summary.data?.home;
    if (!home) return;
    const crowded = home.featured >= home.limit;
    const agreed = await ask({
      tone: "primary",
      title,
      description: `${
        crowded
          ? `As ${home.limit} posições da Home estão com fotos destacadas. Para aparecer, esta também será destacada e ficará no começo.`
          : "A foto vai para o começo das fotos sem destaque."
      } ${leavingText(home)}`,
      confirmText: "Mostrar na Home",
      cancelText: "Deixar fora",
    });
    if (!agreed) return;
    await run(
      `/admin/community/photos/${id}/home`,
      { method: "POST", body: { leaving: home.last?.id ?? null } },
      "A foto está na seleção da Home.",
    );
  }

  async function afterSave(created: boolean, saved: CommunityPhoto) {
    setForm(null);
    notify(
      !created
        ? "Dados da foto atualizados na loja."
        : hidden
          ? "Foto salva. Ela aparece quando a seção voltar a ficar visível na loja."
          : saved.onHome
            ? "Foto publicada e visível na Home."
            : "Foto publicada, mas fora da Home.",
    );
    if (created) {
      setStatus("APPROVED");
      setPage(1);
      setOpenId(null);
    }
    await Promise.all([reload(), refreshResource(photosPath("APPROVED", 1))]);
    if (created && !saved.onHome) await show(saved.id, "Publicada, mas fora da Home. Mostrar agora?");
  }

  async function toggleGallery(enabled: boolean) {
    if (
      !enabled &&
      !(await ask({
        title: "Esconder a Comunidade da loja?",
        description:
          "A seção sai da Home, as fotos deixam de abrir e novos envios ficam pausados. Nada é apagado.",
        confirmText: "Esconder",
      }))
    ) {
      return;
    }
    await run(
      "/admin/community/settings",
      { method: "PUT", body: { enabled } },
      enabled ? "A Comunidade está visível na loja." : "A Comunidade foi escondida da loja.",
    );
  }

  const failure = summary.error ?? photos.error;
  const offset = (page - 1) * 24;
  const hidden = summary.data && !summary.data.enabled;

  return (
    <section className="space-y-5">
      <PageHeader
        title="Comunidade"
        description="Fotos de clientes, que dependem da sua aprovação, e fotos adicionadas por você, publicadas na hora."
        actions={
          <>
            <a href={`${STORE_URL}/#comunidade`} target="_blank" rel="noopener noreferrer" className="btn">
              <ExternalLink size={16} aria-hidden />
              Ver na loja
            </a>
            <button
              type="button"
              disabled={!summary.data}
              onClick={() => setForm("new")}
              className="btn btn-primary"
            >
              <Plus size={17} aria-hidden />
              Adicionar fotografia
            </button>
          </>
        }
      />

      {failure && (
        <LoadError
          message={failure}
          stale={photos.data !== undefined}
          onRetry={() => void reload()}
        />
      )}

      {summary.data && (
        <div className="card flex flex-col gap-x-8 gap-y-2 px-4 py-3 text-sm sm:flex-row sm:flex-wrap sm:items-center sm:px-5">
          <Switch
            checked={summary.data.enabled}
            disabled={busy}
            onChange={(enabled) => void toggleGallery(enabled)}
            label="Seção visível na loja"
          >
            {hidden ? "Seção escondida da loja" : "Seção visível na loja"}
          </Switch>
          {summary.data.oldestPendingAt && (
            <p className="text-[var(--muted)]">
              Mais antiga na fila: {day(summary.data.oldestPendingAt)}
            </p>
          )}
          <p className="text-[var(--muted2)] sm:ml-auto">
            {summary.data.storage.photos} de {summary.data.storage.limit} fotos guardadas,{" "}
            {megabytes(summary.data.storage.bytes)}
          </p>
        </div>
      )}

      <div role="group" aria-label="Situação" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {TABS.map((tab) => (
          <button
            key={tab.status}
            type="button"
            aria-pressed={status === tab.status}
            onClick={() => {
              setStatus(tab.status);
              setPage(1);
              setOpenId(null);
            }}
            className="chip !min-h-14 !justify-between !px-4"
          >
            {tab.label}
            <span className="text-lg font-semibold tabular-nums text-white">
              {summary.data?.counts[tab.status] ?? "—"}
            </span>
          </button>
        ))}
      </div>

      {!photos.data && !photos.error && (
        <div role="status" aria-label="Carregando" className="grid grid-cols-2 gap-3 md:grid-cols-4 2xl:grid-cols-6">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="skeleton aspect-[3/4]" />
          ))}
        </div>
      )}

      {photos.data && items.length === 0 && (
        <EmptyState icon={Images} title={TABS.find((tab) => tab.status === status)?.empty ?? ""}>
          {status === "APPROVED" && "Enquanto isso, a loja mostra o convite para participar."}
        </EmptyState>
      )}

      {items.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-4 2xl:grid-cols-6">
          {items.map((photo, index) => (
            <PhotoCard
              key={photo.id}
              photo={photo}
              place={offset + index + 1}
              // Destacadas e demais têm cada uma a própria ordem.
              edges={{
                first:
                  offset + index === 0 ||
                  (index > 0 && items[index - 1].featured !== photo.featured),
                last:
                  offset + index + 1 === photos.data?.total ||
                  (index + 1 < items.length && items[index + 1].featured !== photo.featured),
              }}
              busy={busy}
              onOpen={() => setOpenId(photo.id)}
              onFeature={() =>
                void run(
                  `/admin/community/photos/${photo.id}/featured`,
                  { method: "PATCH", body: { featured: !photo.featured } },
                  photo.featured ? "Destaque retirado." : "Foto destacada: aparece antes das demais.",
                )
              }
              onMove={(direction) =>
                void run(
                  `/admin/community/photos/${photo.id}/move`,
                  { method: "POST", body: { direction } },
                  null,
                )
              }
            />
          ))}
        </ul>
      )}

      {pages > 1 && <Pagination page={page} totalPages={pages} setPage={setPage} />}

      {opened && form === null && (
        <PhotoDetails
          key={opened.id}
          photo={opened}
          busy={busy}
          onClose={() => setOpenId(null)}
          onModerate={(moderation) => void moderate(opened, moderation)}
          onEdit={() => setForm(opened)}
          onShow={() => void show(opened.id, "Mostrar esta foto na Home?")}
          onRevoke={() => void revoke(opened)}
        />
      )}

      {form !== null && summary.data && (
        <PhotoForm
          photo={form === "new" ? null : form}
          consent={summary.data.consent}
          onClose={() => setForm(null)}
          home={summary.data.home}
          onSaved={(saved) => void afterSave(form === "new", saved)}
        />
      )}
    </section>
  );
}
