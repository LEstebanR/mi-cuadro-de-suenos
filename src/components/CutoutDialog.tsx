"use client";

import { useEffect, useRef, useState } from "react";
import { getSticker } from "@/lib/cutout";
import { segmentAt } from "@/lib/segmenter";
import type { Cutout, Photo } from "@/lib/types";

interface Props {
  photo: Photo | null;
  current: Cutout | undefined;
  onApply: (cutout: Cutout | null) => void;
  onClose: () => void;
}

type Status = { kind: "loading" | "working" | "ready" | "error"; msg?: string };

export default function CutoutDialog({ photo, current, onApply, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [cutout, setCutout] = useState<Cutout | null>(current && current.photoId === photo?.id ? current : null);
  const [point, setPoint] = useState<{ x: number; y: number } | null>(null);
  const [status, setStatus] = useState<Status>({ kind: "loading", msg: "Preparando el recortador…" });

  useEffect(() => {
    const d = dialogRef.current;
    if (photo && d && !d.open) d.showModal();
  }, [photo]);

  const runAt = async (image: HTMLImageElement, x: number, y: number) => {
    if (!photo) return;
    setPoint({ x, y });
    setStatus({ kind: "working", msg: "Recortando…" });
    try {
      const c = await segmentAt(image, photo.id, x, y);
      if (c) {
        setCutout(c);
        setStatus({ kind: "ready" });
      } else {
        setStatus({ kind: "ready", msg: "No encontramos un sujeto ahí. Toca otra parte de la foto." });
      }
    } catch {
      setStatus({ kind: "error", msg: "No se pudo cargar el recortador. Revisa tu conexión e inténtalo de nuevo." });
    }
  };

  // cargar la foto y, si no hay recorte previo, intentar uno automático en el centro
  useEffect(() => {
    if (!photo) return;
    const image = new Image();
    image.onload = () => {
      setImg(image);
      if (cutout) setStatus({ kind: "ready" });
      else void runAt(image, 0.5, 0.5);
    };
    image.onerror = () => setStatus({ kind: "error", msg: "No se pudo cargar la foto." });
    image.src = photo.src;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photo]);

  // vista previa: foto atenuada + silueta resaltada
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !img) return;
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    if (cutout) {
      ctx.fillStyle = "rgba(30,22,14,0.62)";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const [x0, y0, x1, y1] = cutout.bbox;
      ctx.drawImage(getSticker(img, cutout), x0 * canvas.width, y0 * canvas.height, (x1 - x0) * canvas.width, (y1 - y0) * canvas.height);
    }
    if (point) {
      const r = Math.max(10, canvas.width * 0.018);
      ctx.beginPath();
      ctx.arc(point.x * canvas.width, point.y * canvas.height, r, 0, Math.PI * 2);
      ctx.fillStyle = "#b8361f";
      ctx.fill();
      ctx.lineWidth = r * 0.35;
      ctx.strokeStyle = "#fff8ef";
      ctx.stroke();
    }
  }, [img, cutout, point]);

  const onCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!img || status.kind === "working") return;
    const r = e.currentTarget.getBoundingClientRect();
    void runAt(img, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
  };

  const close = () => {
    dialogRef.current?.close();
  };

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      aria-labelledby="cutout-title"
      className="m-auto max-h-[94dvh] w-[min(96vw,760px)] max-w-none rounded-2xl bg-papel p-0 text-tinta shadow-2xl"
    >
      <div className="flex max-h-[94dvh] flex-col">
        <header className="flex items-center gap-3 border-b border-linea px-4 py-3 sm:px-6">
          <h2 id="cutout-title" className="font-display text-xl font-bold">
            Recortar silueta
          </h2>
          <button type="button" onClick={close} className="ml-auto min-h-11 rounded-full px-4 text-sm font-semibold hover:bg-crema">
            Cancelar
          </button>
        </header>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-4 sm:px-6">
          <p className="text-sm text-tinta-suave">
            Toca el sujeto que quieres conservar (por ejemplo, el perro). Si el recorte no queda bien, toca otra parte. Todo ocurre en tu navegador.
          </p>
          <div className="relative grid min-h-48 place-items-center overflow-hidden rounded-xl bg-kraft">
            <canvas
              ref={canvasRef}
              onClick={onCanvasClick}
              role="img"
              aria-label={photo ? `Foto para recortar: ${photo.alt}` : "Foto para recortar"}
              className={`block h-auto max-h-[56dvh] w-auto max-w-full ${status.kind === "working" ? "cursor-wait opacity-80" : "cursor-crosshair"}`}
            />
            {(status.kind === "loading" || status.kind === "working") && (
              <span aria-live="polite" className="absolute rounded-full bg-tinta/85 px-4 py-2 text-sm font-semibold text-papel">
                {status.msg}
              </span>
            )}
          </div>
          {status.msg && (status.kind === "ready" || status.kind === "error") && (
            <p role="alert" className="rounded-lg bg-tomate/10 px-3 py-2 text-sm font-semibold text-tomate-oscuro">
              {status.msg}
            </p>
          )}
        </div>

        <footer className="flex flex-wrap items-center gap-2 border-t border-linea px-4 py-3 sm:px-6">
          {current && (
            <button
              type="button"
              onClick={() => {
                onApply(null);
                close();
              }}
              className="min-h-11 rounded-full px-4 text-sm font-semibold text-tinta-suave underline underline-offset-4 hover:text-tinta"
            >
              Volver a la foto completa
            </button>
          )}
          <button
            type="button"
            disabled={!cutout || status.kind === "working"}
            onClick={() => {
              onApply(cutout);
              close();
            }}
            className="ml-auto min-h-12 rounded-full bg-tomate px-6 font-semibold text-papel hover:bg-tomate-oscuro disabled:cursor-not-allowed disabled:opacity-45"
          >
            Usar recorte
          </button>
        </footer>
      </div>
    </dialog>
  );
}
