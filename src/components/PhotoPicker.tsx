"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { compressImage, formatBytes } from "@/lib/compress";
import { addLocalPhoto } from "@/lib/local-photos";
import { normalize } from "@/lib/match";
import { CATEGORIES, type Photo } from "@/lib/types";

interface Props {
  open: boolean;
  title: string;
  photos: Photo[];
  usedIds: Set<string>;
  onPick: (photo: Photo) => void;
  onAdded: (photo: Photo) => void;
  onDeleteLocal: (photo: Photo) => void;
  onClose: () => void;
}

export default function PhotoPicker({ open, title, photos, usedIds, onPick, onAdded, onDeleteLocal, onClose }: Props) {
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
      className="m-auto h-[min(88dvh,760px)] w-[min(96vw,880px)] max-w-none rounded-xl bg-papel p-0 text-tinta shadow-2xl"
    >
      <div className="flex h-full flex-col">
        <header className="flex items-center gap-3 border-b border-linea px-4 py-3 sm:px-6">
          <h2 id="picker-title" className="font-display text-xl font-bold">
            {title}
          </h2>
          <button type="button" onClick={onClose} className="ml-auto min-h-11 rounded-lg px-4 text-sm font-semibold hover:bg-crema">
            Cerrar
          </button>
        </header>

        <div role="tablist" aria-label="Origen de la foto" className="flex gap-1 px-4 pt-3 sm:px-6">
          {(
            [
              ["catalogo", "Elegir del catálogo"],
              ["subir", "Usar una foto mía"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`min-h-11 rounded-lg px-4 text-sm font-semibold ${tab === id ? "bg-tinta text-papel" : "hover:bg-crema"}`}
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
              {[{ id: "todas", label: "Todas" }, ...(photos.some((p) => p.local) ? [{ id: "mias", label: "Mis fotos" }] : []), ...CATEGORIES].map((c) => (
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
                    Usa una foto tuya
                  </button>
                </p>
              ) : (
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                  {filtered.map((p) => (
                    <li key={p.id} className="relative">
                      <button
                        type="button"
                        onClick={() => onPick(p)}
                        className="group relative block aspect-[4/3] w-full overflow-hidden rounded-lg bg-kraft ring-tomate hover:ring-3"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={p.thumb ?? p.src} alt={p.alt} loading="lazy" decoding="async" className="h-full w-full object-cover" />
                        {usedIds.has(p.id) && (
                          <span className="absolute top-1.5 left-1.5 rounded-full bg-tinta/85 px-2 py-0.5 text-xs text-papel">En tu cuadro</span>
                        )}
                        {p.local && (
                          <span className="absolute right-1.5 bottom-1.5 rounded-full bg-tinta/85 px-2 py-0.5 text-xs font-semibold text-papel">Tuya</span>
                        )}
                      </button>
                      {p.local && (
                        <button
                          type="button"
                          onClick={() => onDeleteLocal(p)}
                          aria-label="Borrar esta foto de tu dispositivo"
                          title="Borrar de tu dispositivo"
                          className="absolute top-1.5 right-1.5 grid size-9 place-items-center rounded-full bg-tinta/85 text-sm text-papel hover:bg-tomate"
                        >
                          ✕
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ) : (
          <LocalPhotoForm onAdded={onAdded} />
        )}
      </div>
    </dialog>
  );
}

function LocalPhotoForm({ onAdded }: { onAdded: (p: Photo) => void }) {
  const [status, setStatus] = useState<{ kind: "idle" | "working" | "error"; msg?: string }>({ kind: "idle" });
  const [info, setInfo] = useState<string | null>(null);

  const onFile = async (f: File | null) => {
    if (!f) return;
    setStatus({ kind: "working", msg: "Preparando tu foto…" });
    try {
      const { blob, width, height } = await compressImage(f);
      const photo = await addLocalPhoto(blob, width, height, f.name);
      setInfo(`${formatBytes(f.size)} → ${formatBytes(blob.size)}`);
      setStatus({ kind: "idle" });
      onAdded(photo);
    } catch {
      setStatus({ kind: "error", msg: "No pudimos usar esa imagen. Prueba con un JPG, PNG o WebP." });
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pt-3 pb-5 sm:px-6">
      <p className="text-sm text-tinta-suave">
        Elige una imagen de tu celular o computador. Se guarda solo en este navegador: no se sube a ningún servidor y nadie más la ve.
      </p>
      <label className="grid min-h-48 cursor-pointer place-items-center rounded-xl border-2 border-dashed border-linea bg-white px-4 text-center text-sm text-tinta-suave hover:border-tinta-suave">
        <span>
          <strong className="block text-base text-tinta">{status.kind === "working" ? status.msg : "Elegir imagen"}</strong>
          JPG, PNG o WebP
        </span>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          disabled={status.kind === "working"}
          onChange={(e) => {
            void onFile(e.target.files?.[0] ?? null);
            e.target.value = "";
          }}
        />
      </label>
      {info && <p className="text-sm text-tinta-suave">Optimizada para el cuadro: {info}</p>}
      {status.kind === "error" && (
        <p role="alert" className="rounded-lg bg-tomate/10 px-3 py-2 text-sm font-semibold text-tomate-oscuro">
          {status.msg}
        </p>
      )}
    </div>
  );
}
