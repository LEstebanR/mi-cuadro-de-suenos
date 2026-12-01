"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { compressImage, formatBytes } from "@/lib/compress";
import { normalize } from "@/lib/match";
import { CATEGORIES, type Photo } from "@/lib/types";

interface Props {
  open: boolean;
  title: string;
  photos: Photo[];
  usedIds: Set<string>;
  onPick: (photo: Photo) => void;
  onUploaded: (photo: Photo) => void;
  onClose: () => void;
}

export default function PhotoPicker({ open, title, photos, usedIds, onPick, onUploaded, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<"catalogo" | "subir">("catalogo");
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<string>("todas");

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const filtered = useMemo(() => {
    const q = normalize(query);
    return photos.filter(
      (p) =>
        (cat === "todas" || p.categories.includes(cat)) &&
        (!q || normalize([p.alt, ...p.tags, ...p.categories].join(" ")).includes(q)),
    );
  }, [photos, query, cat]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="picker-title"
      className="m-auto h-[min(88dvh,760px)] w-[min(96vw,880px)] max-w-none rounded-2xl bg-papel p-0 text-tinta shadow-2xl"
    >
      <div className="flex h-full flex-col">
        <header className="flex items-center gap-3 border-b border-linea px-4 py-3 sm:px-6">
          <h2 id="picker-title" className="font-display text-xl font-bold">
            {title}
          </h2>
          <button type="button" onClick={onClose} className="ml-auto min-h-11 rounded-full px-4 text-sm font-semibold hover:bg-crema">
            Cerrar
          </button>
        </header>

        <div role="tablist" aria-label="Origen de la foto" className="flex gap-1 px-4 pt-3 sm:px-6">
          {(
            [
              ["catalogo", "Elegir del catálogo"],
              ["subir", "Subir una foto"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`min-h-11 rounded-full px-4 text-sm font-semibold ${tab === id ? "bg-tinta text-papel" : "hover:bg-crema"}`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "catalogo" ? (
          <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 pt-3 pb-4 sm:px-6">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar: playa, libros, ahorro…"
              aria-label="Buscar fotos"
              className="min-h-11 rounded-xl border border-linea bg-white px-4"
            />
            <div className="flex flex-wrap gap-1.5" aria-label="Filtrar por categoría">
              {[{ id: "todas", label: "Todas" }, ...CATEGORIES].map((c) => (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={cat === c.id}
                  onClick={() => setCat(c.id)}
                  className={`min-h-9 rounded-full border px-3 text-sm ${cat === c.id ? "border-tinta bg-tinta text-papel" : "border-linea bg-white hover:border-tinta-suave"}`}
                >
                  {c.label}
                </button>
              ))}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {filtered.length === 0 ? (
                <p className="py-10 text-center text-tinta-suave">
                  No hay fotos con esa búsqueda.{" "}
                  <button type="button" className="font-semibold text-tomate underline" onClick={() => setTab("subir")}>
                    Sube la tuya
                  </button>
                </p>
              ) : (
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                  {filtered.map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        onClick={() => onPick(p)}
                        className="group relative block aspect-[4/3] w-full overflow-hidden rounded-lg bg-kraft ring-tomate hover:ring-3"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={p.src} alt={p.alt} loading="lazy" className="h-full w-full object-cover" />
                        {usedIds.has(p.id) && (
                          <span className="absolute top-1.5 left-1.5 rounded-full bg-tinta/85 px-2 py-0.5 text-xs text-papel">En tu cuadro</span>
                        )}
                        {p.uploaded && (
                          <span className="absolute right-1.5 bottom-1.5 rounded-full bg-mostaza px-2 py-0.5 text-xs font-semibold text-tinta">Comunidad</span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ) : (
          <UploadForm onUploaded={onUploaded} />
        )}
      </div>
    </dialog>
  );
}

function UploadForm({ onUploaded }: { onUploaded: (p: Photo) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [compressed, setCompressed] = useState<{ blob: Blob; width: number; height: number } | null>(null);
  const [description, setDescription] = useState("");
  const [cats, setCats] = useState<string[]>([]);
  const [tags, setTags] = useState("");
  const [author, setAuthor] = useState("");
  const [consent, setConsent] = useState(false);
  const [status, setStatus] = useState<{ kind: "idle" | "working" | "error"; msg?: string }>({ kind: "idle" });

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  const onFile = async (f: File | null) => {
    setFile(f);
    setCompressed(null);
    setPreview(f ? URL.createObjectURL(f) : null);
    if (!f) return;
    setStatus({ kind: "working", msg: "Comprimiendo…" });
    try {
      setCompressed(await compressImage(f));
      setStatus({ kind: "idle" });
    } catch {
      setStatus({ kind: "error", msg: "No pudimos leer esa imagen. Prueba con un JPG, PNG o WebP." });
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!compressed) return;
    setStatus({ kind: "working", msg: "Subiendo…" });
    const fd = new FormData();
    fd.set("file", compressed.blob, compressed.blob.type === "image/webp" ? "foto.webp" : "foto.jpg");
    fd.set("description", description);
    cats.forEach((c) => fd.append("categories", c));
    fd.set("tags", tags);
    fd.set("author", author);
    fd.set("consent", consent ? "si" : "no");
    try {
      const res = await fetch("/api/photos", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "No se pudo subir la foto.");
      onUploaded(data.photo as Photo);
      setStatus({ kind: "idle" });
    } catch (err) {
      setStatus({ kind: "error", msg: err instanceof Error ? err.message : "No se pudo subir la foto." });
    }
  };

  const ready = compressed && description.trim().length >= 3 && cats.length > 0 && consent && status.kind !== "working";

  return (
    <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pt-3 pb-5 sm:px-6">
      <p className="text-sm text-tinta-suave">
        ¿No encontraste una foto que te represente? Súbela y descríbela: quedará en el catálogo para que otras personas también la usen.
      </p>
      <div className="grid gap-4 sm:grid-cols-[220px_1fr]">
        <label className="relative grid aspect-[4/3] cursor-pointer place-items-center overflow-hidden rounded-xl border-2 border-dashed border-linea bg-white text-center text-sm text-tinta-suave hover:border-tinta-suave">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="Vista previa de la foto elegida" className="absolute inset-0 h-full w-full object-cover" />
          ) : (
            <span className="px-4">
              <strong className="block text-tinta">Elegir imagen</strong>JPG, PNG o WebP
            </span>
          )}
          <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => onFile(e.target.files?.[0] ?? null)} />
        </label>
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-sm font-semibold">
            Descripción
            <input
              required
              minLength={3}
              maxLength={140}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ej.: Atardecer en el desierto de la Tatacoa"
              className="min-h-11 rounded-xl border border-linea bg-white px-3 font-normal"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold">
            Palabras clave <span className="font-normal text-tinta-suave">(opcional, separadas por comas)</span>
            <input
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="desierto, colombia, viajar"
              className="min-h-11 rounded-xl border border-linea bg-white px-3 font-normal"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold">
            Crédito <span className="font-normal text-tinta-suave">(opcional: tu nombre o el de quien tomó la foto)</span>
            <input value={author} maxLength={80} onChange={(e) => setAuthor(e.target.value)} className="min-h-11 rounded-xl border border-linea bg-white px-3 font-normal" />
          </label>
        </div>
      </div>

      {file && compressed && (
        <p className="text-sm text-tinta-suave">
          Comprimida para subir: {formatBytes(file.size)} → <strong className="text-tinta">{formatBytes(compressed.blob.size)}</strong> ({compressed.width} × {compressed.height} px)
        </p>
      )}

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-semibold">Categorías</legend>
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((c) => {
            const on = cats.includes(c.id);
            return (
              <label key={c.id} className={`flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-sm ${on ? "border-tinta bg-tinta text-papel" : "border-linea bg-white"}`}>
                <input type="checkbox" className="sr-only" checked={on} onChange={() => setCats(on ? cats.filter((x) => x !== c.id) : [...cats, c.id])} />
                {c.label}
              </label>
            );
          })}
        </div>
      </fieldset>

      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 size-5 accent-tomate" />
        <span>Confirmo que tengo derecho a compartir esta imagen, que no muestra contenido ofensivo ni datos privados, y que cualquier persona podrá usarla en su cuadro.</span>
      </label>

      {status.kind === "error" && (
        <p role="alert" className="rounded-lg bg-tomate/10 px-3 py-2 text-sm font-semibold text-tomate-oscuro">
          {status.msg}
        </p>
      )}

      <div className="flex items-center gap-3">
        <button type="submit" disabled={!ready} className="min-h-12 rounded-full bg-tomate px-6 font-semibold text-papel hover:bg-tomate-oscuro disabled:cursor-not-allowed disabled:opacity-45">
          Subir y usar
        </button>
        {status.kind === "working" && <span aria-live="polite" className="text-sm text-tinta-suave">{status.msg}</span>}
      </div>
    </form>
  );
}
