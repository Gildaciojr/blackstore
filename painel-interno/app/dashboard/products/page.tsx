"use client";

import { useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { Product } from "./types/types";
import { stockChanges, type StockSnapshot } from "./stock";
import { moneyInput, parseMoney } from "@/lib/money";
import SizeGrid, { variantSettingsPayload, type SizeSettings } from "./components/SizeGrid";

type Category = {
  id: string;
  name: string;
  slug: string;
};

export default function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);

  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [inputKey, setInputKey] = useState(0);

  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const uploadedImagesRef = useRef<string[]>([]);
  const stockSnapshotRef = useRef<StockSnapshot | null>(null);
  /** Preços e situações lidos ao abrir a edição. */
  const readRef = useRef<Product | null>(null);

  const [form, setForm] = useState({
    name: "",
    slug: "",
    description: "",
    price: "",
    oldPrice: "",
    stock: "",
    image: "",
    images: [] as string[], // 🔥 NOVO
    categoryId: "",
  });

  const [editingId, setEditingId] = useState<string | null>(null);

  const [variants, setVariants] = useState<
    { size: "PP" | "P" | "M" | "G" | "GG"; stock: number }[]
  >([]);

  const [sizeSettings, setSizeSettings] = useState<SizeSettings>({});
  const [productActive, setProductActive] = useState(true);
  const [wholesaleEnabled, setWholesaleEnabled] = useState(true);
  const [singleSize, setSingleSize] = useState(false);

  const editingProduct = products.find((product) => product.id === editingId);

  function resetCommerceFields() {
    setSizeSettings({});
    setProductActive(true);
    setWholesaleEnabled(true);
    setSingleSize(false);
  }

  function addVariant(size: "PP" | "P" | "M" | "G" | "GG") {
    setVariants((prev) => {
      if (prev.some((v) => v.size === size)) return prev;
      return [...prev, { size, stock: 0 }];
    });
  }

  type Size = "PP" | "P" | "M" | "G" | "GG";

  function updateVariant(size: Size, stock: number) {
    setVariants((prev) =>
      prev.map((v) => (v.size === size ? { ...v, stock } : v)),
    );
  }

  function removeVariant(size: Size) {
    setVariants((prev) => prev.filter((v) => v.size !== size));
  }

  function resolveImage(url: string) {
    if (!url) return "";

    if (url.startsWith("http")) return url;

    if (url.startsWith("/uploads")) {
      return `${process.env.NEXT_PUBLIC_API_URL}${url}`;
    }

    if (url.startsWith("/images")) return url;

    return `${process.env.NEXT_PUBLIC_API_URL}/${url}`;
  }

  async function loadProducts() {
    const data = await apiFetch<Product[]>("/admin/products");
    setProducts(data);
  }

  async function loadCategories() {
    const data = await apiFetch<Category[]>("/categories");
    setCategories(data);
  }

  async function loadData() {
    await Promise.all([loadProducts(), loadCategories()]);
    setLoading(false);
  }

  useEffect(() => {
    queueMicrotask(() => {
      loadData();
    });
  }, []);

  function handleChange(
    e: React.ChangeEvent<
      HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
    >,
  ) {
    const { name, value } = e.target;

    setForm((prev) => {
      if (name === "name") {
        return {
          ...prev,
          name: value,
          slug: editingId ? prev.slug : generateSlug(value),
        };
      }

      if (name === "slug") {
        return {
          ...prev,
          slug: generateSlug(value),
        };
      }

      return {
        ...prev,
        [name]: value,
      };
    });
  }

  function generateSlug(value: string) {
    return value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim()
      .replace(/\s+/g, "-")
      .replace(/[^\w-]+/g, "")
      .replace(/--+/g, "-");
  }

  async function uploadImage(file: File) {
    const formData = new FormData();
    formData.append("file", file);

    const token = localStorage.getItem("admin_token");

    const res = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL}/upload/product`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      },
    );

    if (!res.ok) throw new Error("Erro no upload");

    const data: { filename: string; url: string } = await res.json();
    return data.url;
  }

  async function handleSubmit() {
    try {
      if (!form.categoryId) {
        alert("Selecione uma categoria");
        return;
      }

      if (!editingId && uploadedImagesRef.current.length === 0) {
        alert("Envie ao menos uma imagem antes de salvar");
        return;
      }

      const price = parseMoney(form.price);
      if (typeof price !== "number" || price <= 0) {
        alert("Preço inválido. Use o formato 129,90.");
        return;
      }
      const oldPrice = parseMoney(form.oldPrice);
      if (oldPrice === null) {
        alert("Preço antigo inválido. Use o formato 129,90 ou deixe em branco.");
        return;
      }
      if (!editingId && variants.length === 0 && !singleSize) {
        alert("Escolha os tamanhos ou marque o produto como tamanho único (acessório).");
        return;
      }
      const read = readRef.current;
      const sizeChanges = variantSettingsPayload(
        sizeSettings,
        variants.map((variant) => variant.size),
        read?.variants ?? [],
      );

      setSaving(true);

      const totalStock =
        variants.length > 0
          ? variants.reduce((sum, v) => sum + v.stock, 0)
          : Number(form.stock);

      const stockFields =
        editingId && stockSnapshotRef.current
          ? stockChanges(
              stockSnapshotRef.current,
              Number(form.stock),
              variants,
            )
          : {
              stock: totalStock,
              variants: variants.length > 0 ? variants : undefined,
            };

      // 🔥 GARANTIA DE CONSISTÊNCIA
      const finalImages =
        uploadedImagesRef.current.length > 0
          ? uploadedImagesRef.current
          : form.images || [];

      const payload = {
        name: form.name,
        slug: form.slug || generateSlug(form.name),
        description: form.description || undefined,
        price,
        oldPrice: typeof oldPrice === "number" && oldPrice > 0 ? oldPrice : undefined,
        ...(editingId && read
          ? {
              expectedPrice: read.price,
              expectedOldPrice: read.oldPrice ?? null,
              expectedActive: read.active !== false,
              expectedWholesaleEnabled: read.wholesaleEnabled !== false,
            }
          : { singleSize: variants.length === 0 ? singleSize : undefined }),

        // 🔥 NUNCA DEIXA QUEBRAR
        image: finalImages[0],

        ...stockFields,
        categoryId: form.categoryId,
        active: productActive,
        wholesaleEnabled,
        variantSettings: sizeChanges,

        // 🔥 SÓ ENVIA SE EXISTIR
        medias: finalImages.length > 0 ? finalImages : undefined,
      };

      if (editingId) {
        await apiFetch(`/admin/products/${editingId}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch("/admin/products", {
          method: "POST",
          body: JSON.stringify(payload),
        });
      }

      uploadedImagesRef.current = [];

      setForm({
        name: "",
        slug: "",
        description: "",
        price: "",
        oldPrice: "",
        stock: "",
        image: "",
        images: [],
        categoryId: "",
      });

      setVariants([]);
      resetCommerceFields();
      setEditingId(null);

      await loadProducts();
    } catch (error) {
      alert(
        error instanceof Error
          ? `Erro ao salvar produto: ${error.message}`
          : "Erro ao salvar produto",
      );
      await loadProducts();
    } finally {
      setSaving(false);
    }
  }

  function handleEdit(product: Product) {
    setEditingId(product.id);
    readRef.current = product;

    stockSnapshotRef.current = {
      stock: product.stock,
      variants:
        product.variants?.map((v) => ({ size: v.size, stock: v.stock })) || [],
    };

    const existingImages =
      product.medias?.map((m: { url: string }) => m.url) || [];

    // 🔥 CRÍTICO
    uploadedImagesRef.current = existingImages;

    setForm({
      name: product.name,
      slug: product.slug,
      description: product.description ?? "",
      price: moneyInput(product.price),
      oldPrice: product.oldPrice ? moneyInput(product.oldPrice) : "",
      stock: String(product.stock),
      image: product.image,
      images: existingImages,
      categoryId: product.categoryId ?? "",
    });

    setVariants(
      product.variants?.map((v) => ({
        size: v.size,
        stock: v.stock,
      })) || [],
    );

    setImagePreview(resolveImage(product.image));
    setProductActive(product.active !== false);
    setWholesaleEnabled(product.wholesaleEnabled !== false);
    setSizeSettings(
      Object.fromEntries(
        (product.variants ?? []).map((variant) => [
          variant.size,
          {
            price: variant.priceCents ? moneyInput(variant.priceCents / 100) : "",
            active: variant.active !== false,
          },
        ]),
      ),
    );
  }

  async function handleDelete(id: string) {
    const confirmed = confirm("Deseja excluir este produto?");
    if (!confirmed) return;

    try {
      await apiFetch(`/admin/products/${id}`, {
        method: "DELETE",
      });

      if (editingId === id) {
        setEditingId(null);
        setImagePreview(null);
        setForm({
          name: "",
          slug: "",
          description: "",
          price: "",
          oldPrice: "",
          stock: "",
          image: "",
          images: [], // 🔥 OK aqui
          categoryId: "",
        });

        setVariants([]);
        resetCommerceFields();
      }

      await loadProducts();
    } catch {
      alert("Erro ao excluir produto");
    }
  }

  if (loading) return <p>Carregando...</p>;

  return (
    <section
      className="
      w-full
      max-w-6xl
      mx-auto
      mx-auto
      py-6 sm:py-10
      space-y-10
      overflow-x-hidden
      "
    >
      {/* HEADER */}
      <div className="relative space-y-4">
        <div
          className="
    absolute inset-0 blur-3xl opacity-20
    bg-[radial-gradient(circle_at_20%_20%,rgba(212,175,55,0.25),transparent_60%)]
    pointer-events-none
  "
        />

        <div className="relative z-10">
          <p className="text-[10px] tracking-[0.5em] uppercase text-white/30">
            Painel Administrativo
          </p>

          <h1
            className="
      text-3xl sm:text-4xl md:text-5xl
      font-light
      leading-tight
      bg-gradient-to-r from-white via-white to-white/60
      bg-clip-text text-transparent
    "
          >
            Gestão de Produtos
          </h1>

          <p className="text-sm text-white/40 max-w-xl mt-2">
            Crie, edite e organize seus produtos com controle total e visual
            premium.
          </p>
        </div>
      </div>

      {/* FORM */}
      <div className="bs-glass p-4 sm:p-6 md:p-8 rounded-3xl border border-white/10 space-y-8 backdrop-blur-xl overflow-hidden">
        <h2 className="text-xl">
          {editingId ? "Editar produto" : "Novo produto"}
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 w-full min-w-0">
          <div>
            <label className="text-xs uppercase tracking-[0.2em] text-white/50 mb-1 block">
              Nome
            </label>
            <input
              name="name"
              value={form.name}
              onChange={handleChange}
              className="input"
            />
          </div>

          <div>
            <label className="text-xs uppercase tracking-[0.2em] text-white/50 mb-1 block">
              Slug
            </label>
            <input
              name="slug"
              value={form.slug}
              onChange={handleChange}
              className="input"
            />
          </div>

          <div className="md:col-span-2">
            <label className="text-xs uppercase tracking-[0.2em] text-white/50 mb-1 block">
              Descrição
            </label>
            <textarea
              name="description"
              value={form.description}
              onChange={handleChange}
              className="input"
            />
          </div>

          <div>
            <label className="text-xs uppercase tracking-[0.2em] text-white/50 mb-1 block">
              Preço
            </label>
            <input
              type="text"
              inputMode="decimal"
              name="price"
              value={form.price}
              onChange={handleChange}
              className="input"
            />
          </div>

          <div>
            <label className="text-xs uppercase tracking-[0.2em] text-white/50 mb-1 block">
              Preço antigo
            </label>
            <input
              type="text"
              inputMode="decimal"
              name="oldPrice"
              value={form.oldPrice}
              onChange={handleChange}
              className="input"
            />
          </div>

          <div>
            <label className="text-xs uppercase tracking-[0.2em] text-white/50 mb-1 block">
              {variants.length > 0
                ? "Estoque físico (soma dos tamanhos)"
                : "Estoque físico"}
            </label>
            <input
              type="number"
              name="stock"
              value={
                variants.length > 0
                  ? variants.reduce((sum, v) => sum + v.stock, 0)
                  : form.stock
              }
              disabled={variants.length > 0}
              onChange={handleChange}
              className="input"
            />
            {editingProduct && variants.length === 0 && (
              <p className="text-xs text-white/50 mt-1">
                Reservado: {editingProduct.reservedStock ?? 0}
              </p>
            )}
          </div>

          <div>
            <label className="text-xs uppercase tracking-[0.2em] text-white/50 mb-1 block">
              Categoria
            </label>
            <select
              name="categoryId"
              value={form.categoryId}
              onChange={handleChange}
              className="input"
            >
              <option value="">Selecionar</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {/* 🔥 VARIANTS (INSERIDO NO LOCAL CORRETO) */}
          <div className="md:col-span-2">
            <label className="text-xs uppercase tracking-[0.2em] text-white/50 mb-2 block">
              Tamanhos
            </label>

            <div className="flex gap-2 flex-wrap mb-4">
              {(["PP", "P", "M", "G", "GG"] as const).map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => addVariant(size)}
                  className="
          px-3 py-1 text-xs
          border border-white/20
          rounded-full
          hover:border-[var(--gold)]
          transition
        "
                >
                  {size}
                </button>
              ))}
            </div>

            {variants.length > 0 && (
              <div className="space-y-2">
                {variants.map((v) => (
                  <div key={v.size} className="flex items-center gap-3">
                    <span className="w-10 text-sm">{v.size}</span>

                    <input
                      type="number"
                      min={0}
                      step={1}
                      value={v.stock}
                      onChange={(e) => {
                        const value = Number(e.target.value);

                        updateVariant(
                          v.size,
                          Number.isNaN(value) || value < 0 ? 0 : value,
                        );
                      }}
                      className="input w-32"
                      placeholder="Estoque"
                    />

                    {editingProduct && (
                      <span className="text-xs text-white/50">
                        Reservado:{" "}
                        {editingProduct.variants?.find((o) => o.size === v.size)
                          ?.reservedStock ?? 0}
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => removeVariant(v.size)}
                      className="text-red-400 text-xs"
                    >
                      Remover
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="md:col-span-2 flex flex-wrap gap-x-8 gap-y-3 text-sm">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                className="h-5 w-5 accent-[var(--gold)]"
                checked={productActive}
                onChange={(e) => setProductActive(e.target.checked)}
              />
              Produto à venda na loja
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                className="h-5 w-5 accent-[var(--gold)]"
                checked={wholesaleEnabled}
                onChange={(e) => setWholesaleEnabled(e.target.checked)}
              />
              Participa do atacado
            </label>
            {!editingId && variants.length === 0 && (
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  className="h-5 w-5 accent-[var(--gold)]"
                  checked={singleSize}
                  onChange={(e) => setSingleSize(e.target.checked)}
                />
                Tamanho único (acessório)
              </label>
            )}
          </div>

          {variants.length > 0 && (
            <div className="md:col-span-2">
              <SizeGrid
                productId={editingId}
                price={(() => {
                  const typed = parseMoney(form.price);
                  return typeof typed === "number" ? typed : Number.NaN;
                })()}
                wholesaleEnabled={wholesaleEnabled}
                variants={variants}
                saved={editingProduct?.variants ?? []}
                settings={sizeSettings}
                onChange={setSizeSettings}
              />
            </div>
          )}

          <div className="md:col-span-2">
            <label className="text-xs uppercase tracking-[0.2em] text-white/50 mb-2 block">
              Imagens
            </label>

            <input
              key={inputKey}
              type="file"
              multiple
              className="
          w-full
          text-sm
          bg-black/40
          border border-white/20
          rounded-lg
          p-2
          file:mr-4
          file:py-2
          file:px-4
          file:rounded-full
          file:border-0
          file:text-xs
          file:font-semibold
          file:bg-[var(--gold)]
          file:text-black
          hover:file:opacity-90
        "
              onChange={async (e) => {
                const files = e.target.files;

                if (!files || files.length === 0) return;

                setUploading(true);

                try {
                  const newUrls: string[] = [];

                  for (const file of Array.from(files)) {
                    const url = await uploadImage(file);
                    newUrls.push(url);
                  }

                  uploadedImagesRef.current = [
                    ...uploadedImagesRef.current,
                    ...newUrls,
                  ];

                  console.log("🧠 REF ATUAL:", uploadedImagesRef.current);

                  setForm((prev) => ({
                    ...prev,
                    image: uploadedImagesRef.current[0] || "",
                    images: [...uploadedImagesRef.current],
                  }));
                } catch (err) {
                  console.error(err);
                } finally {
                  setUploading(false);
                  setInputKey((prev) => prev + 1);
                }
              }}
            />

            {uploading && (
              <p className="text-xs text-white/50 mt-2">Enviando imagens...</p>
            )}

            {/* PREVIEW PRINCIPAL */}
            {form.images.length > 0 && (
              <img
                src={resolveImage(form.images[0])}
                className="mt-4 w-32 h-32 object-cover rounded-lg border border-white/10"
              />
            )}

            {/* GALERIA */}
            {form.images.length > 0 && (
              <div className="flex gap-2 mt-4 flex-wrap">
                {form.images.map((img, i) => (
                  <div key={i} className="relative">
                    <img
                      src={resolveImage(img)}
                      className="w-20 h-20 object-cover rounded-lg border border-white/10"
                    />

                    <button
                      type="button"
                      onClick={() => {
                        uploadedImagesRef.current =
                          uploadedImagesRef.current.filter(
                            (_, index) => index !== i,
                          );

                        setForm((prev) => ({
                          ...prev,
                          images: [...uploadedImagesRef.current],
                          image: uploadedImagesRef.current[0] || "",
                        }));
                      }}
                      className="
                  absolute -top-2 -right-2
                  bg-red-500 text-white
                  text-xs
                  rounded-full
                  w-5 h-5
                  flex items-center justify-center
                  hover:bg-red-600
                  transition
                "
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <button
          onClick={handleSubmit}
          disabled={saving}
          className="
      w-full sm:w-auto
      bg-[var(--gold)]
      text-black
      px-6 py-3
      rounded-full
      font-medium
      hover:scale-[1.02]
      transition
      disabled:opacity-50
      disabled:cursor-not-allowed
    "
        >
          {saving
            ? "Salvando..."
            : editingId
              ? "Atualizar produto"
              : "Criar produto"}
        </button>
      </div>

      {/* LISTA */}
      <div className="space-y-4">
        {products.map((p) => (
          <div
            key={p.id}
            className="
            group
            relative
            bg-white/[0.03]
            p-4 sm:p-5
            rounded-2xl
            border border-white/10
            flex flex-col md:flex-row md:items-center justify-between gap-4
            transition
            hover:border-[var(--gold)]
            hover:bg-white/[0.05]
            hover:scale-[1.01]
            hover:shadow-[0_0_30px_rgba(212,175,55,0.08)]
            "
          >
            <div
              className="
              absolute inset-0 opacity-0 group-hover:opacity-100 transition
              bg-[radial-gradient(circle_at_80%_20%,rgba(212,175,55,0.08),transparent_60%)]
              pointer-events-none
              "
            />

            <div className="flex gap-4 items-center relative">
              <img
                src={resolveImage(p.image)}
                alt={p.name}
                className="
                w-16 h-16 object-cover rounded-lg border border-white/10
                group-hover:scale-[1.05]
                transition
                "
              />
              <div>
                <p className="text-white font-medium">{p.name}</p>
                <p className="text-xs text-white/50">{p.slug}</p>
                {(p.active === false || p.wholesaleEnabled === false) && (
                  <p className="text-xs text-amber-300">
                    {p.active === false ? "Fora da loja" : "Fora do atacado"}
                  </p>
                )}
              </div>
            </div>

            <div className="flex gap-6 text-sm text-white/80 relative">
              <span className="font-medium text-white">
                R${" "}
                {p.price.toLocaleString("pt-BR", {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </span>
              <span>
                Físico {p.stock} · Reservado {p.reservedStock ?? 0} ·
                Disponível {Math.max(0, p.stock - (p.reservedStock ?? 0))}
              </span>
            </div>

            <div className="flex gap-4 items-center relative">
              <button
                onClick={() => handleEdit(p)}
                className="
                text-xs
                uppercase
                tracking-[0.2em]
                text-[var(--gold)]
                hover:opacity-80
                transition
                "
              >
                Editar
              </button>

              <button
                onClick={() => handleDelete(p.id)}
                className="
                text-xs
                uppercase
                tracking-[0.2em]
                text-red-400
                hover:text-red-300
                transition
                "
              >
                Excluir
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
