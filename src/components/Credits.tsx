"use client";

import { useEffect, useRef } from "react";
import type { Photo } from "@/lib/types";

export default function Credits({ open, photos, onClose }: { open: boolean; photos: Photo[]; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (open && d && !d.open) d.showModal();
    if (!open && d?.open) d.close();
  }, [open]);

  const builtin = photos.filter((p) => !p.uploaded);
  const community = photos.filter((p) => p.uploaded);

  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="credits-title" className="m-auto max-h-[88dvh] w-[min(96vw,720px)] max-w-none rounded-2xl bg-papel p-0 text-tinta shadow-2xl">
      <header className="sticky top-0 flex items-center border-b border-linea bg-papel px-5 py-3">
        <h2 id="credits-title" className="font-display text-xl font-bold">
          Créditos de las fotos
        </h2>
        <button type="button" onClick={onClose} className="ml-auto min-h-11 rounded-full px-4 text-sm font-semibold hover:bg-crema">
          Cerrar
        </button>
      </header>
      <div className="space-y-6 px-5 py-4 text-sm">
        <p className="text-tinta-suave">
          Las fotos del catálogo vienen de Wikimedia Commons y se usan según su licencia (dominio público, CC0, CC BY o CC BY-SA). Se recortaron y
          redimensionaron para el collage.
        </p>
        <ul className="divide-y divide-linea">
          {builtin.map((p) => (
            <li key={p.id} className="flex gap-3 py-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.src} alt="" loading="lazy" className="size-14 shrink-0 rounded object-cover" />
              <div>
                <p className="font-semibold">{p.alt}</p>
                <p className="text-tinta-suave">
                  {p.author} ·{" "}
                  {p.licenseUrl ? (
                    <a href={p.licenseUrl} target="_blank" rel="noreferrer" className="underline">
                      {p.license}
                    </a>
                  ) : (
                    p.license
                  )}
                  {p.source && (
                    <>
                      {" · "}
                      <a href={p.source} target="_blank" rel="noreferrer" className="underline">
                        Fuente
                      </a>
                    </>
                  )}
                </p>
              </div>
            </li>
          ))}
        </ul>
        {community.length > 0 && (
          <section>
            <h3 className="mb-1 font-display text-lg font-bold">Fotos de la comunidad</h3>
            <ul className="divide-y divide-linea">
              {community.map((p) => (
                <li key={p.id} className="py-2">
                  <span className="font-semibold">{p.alt}</span> · <span className="text-tinta-suave">{p.author}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </dialog>
  );
}
