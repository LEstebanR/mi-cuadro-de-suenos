"use client";

import { useEffect, useRef, useState } from "react";
import { cutoutFromPolygon, getSticker } from "@/lib/cutout";
import { segmentAt } from "@/lib/segmenter";
import { Loader } from "./Logo";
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
  const [status, setStatus] = useState<Status>({ kind: "loading", msg: "Preparando el recortador (solo tarda la primera vez)…" });
  const [mode, setMode] = useState<"auto" | "manual">("auto");
  const [path, setPath] = useState<{ x: number; y: number }[]>([]);
  const drawingRef = useRef(false);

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
        setStatus({ kind: "ready", msg: "No encontramos un sujeto ahí. Toca otra parte de la foto o dibuja el contorno a mano." });
      }
    } catch {
      setMode("manual");
      setStatus({ kind: "error", msg: "El recorte automático no funcionó en este navegador. Dibuja el contorno a mano." });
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
    if (path.length > 1) {
      ctx.save();
      ctx.lineWidth = Math.max(3, canvas.width * 0.006);
      ctx.lineJoin = ctx.lineCap = "round";
      ctx.strokeStyle = "#e3a92b";
      ctx.setLineDash([canvas.width * 0.015, canvas.width * 0.01]);
      ctx.beginPath();
      path.forEach((p, i) => (i ? ctx.lineTo(p.x * canvas.width, p.y * canvas.height) : ctx.moveTo(p.x * canvas.width, p.y * canvas.height)));
      if (!drawingRef.current) ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }
    if (point && mode === "auto") {
      const r = Math.max(10, canvas.width * 0.018);
      ctx.beginPath();
      ctx.arc(point.x * canvas.width, point.y * canvas.height, r, 0, Math.PI * 2);
      ctx.fillStyle = "#b8361f";
      ctx.fill();
      ctx.lineWidth = r * 0.35;
      ctx.strokeStyle = "#fff8ef";
      ctx.stroke();
    }
  }, [img, cutout, point, path, mode]);

  const norm = (e: React.PointerEvent<HTMLCanvasElement> | React.MouseEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (mode !== "manual" || !img) return;
    drawingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    setCutout(null);
    setPath([norm(e)]);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (mode !== "manual" || !drawingRef.current) return;
    const p = norm(e);
    setPath((prev) => {
      const last = prev[prev.length - 1];
      return last && Math.hypot(p.x - last.x, p.y - last.y) < 0.004 ? prev : [...prev, p];
    });
  };
  const onPointerUp = () => {
    if (mode !== "manual" || !drawingRef.current || !img || !photo) return;
    drawingRef.current = false;
    const c = cutoutFromPolygon(photo.id, path, img.naturalWidth, img.naturalHeight);
    if (c) {
      setCutout(c);
      setStatus({ kind: "ready" });
    } else {
      setPath([]);
      setStatus({ kind: "ready", msg: "Dibuja una figura más grande alrededor del sujeto." });
    }
  };

  const onCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (mode !== "auto" || !img || status.kind === "working") return;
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
      className="m-auto max-h-[94dvh] w-[min(96vw,760px)] max-w-none rounded-xl bg-papel p-0 text-tinta shadow-2xl"
    >
      <div className="flex max-h-[94dvh] flex-col">
        <header className="flex items-center gap-3 border-b border-linea px-4 py-3 sm:px-6">
          <h2 id="cutout-title" className="font-display text-xl font-bold">
            Recortar silueta
          </h2>
          <button type="button" onClick={close} className="ml-auto min-h-11 rounded-lg px-4 text-sm font-semibold hover:bg-crema">
            Cancelar
          </button>
        </header>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-4 sm:px-6">
          <div role="radiogroup" aria-label="Forma de recortar" className="flex w-fit rounded-lg border border-linea bg-papel p-0.5">
            {(
              [
                ["auto", "Tocar el sujeto"],
                ["manual", "Dibujar a mano"],
              ] as const
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={mode === m}
                onClick={() => {
                  setMode(m);
                  setPath([]);
                  setPoint(null);
                }}
                className={`min-h-10 rounded-lg px-4 text-sm font-semibold ${mode === m ? "bg-tinta text-papel" : "text-tinta-suave hover:text-tinta"}`}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="text-sm text-tinta-suave">
            {mode === "auto"
              ? "Toca el sujeto que quieres conservar (por ejemplo, el perro). Si no queda bien, toca otra parte o dibuja el contorno a mano."
              : "Con el dedo o el mouse, dibuja el contorno alrededor de lo que quieres conservar y suelta para cerrarlo."}
          </p>
          <div className="relative grid min-h-48 place-items-center overflow-hidden rounded-xl bg-kraft">
            <canvas
              ref={canvasRef}
              onClick={onCanvasClick}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              role="img"
              aria-label={photo ? `Foto para recortar: ${photo.alt}` : "Foto para recortar"}
              className={`block h-auto max-h-[56dvh] w-auto max-w-full ${mode === "manual" ? "touch-none" : ""} ${status.kind === "working" ? "cursor-wait opacity-80" : "cursor-crosshair"}`}
            />
            {(status.kind === "loading" || status.kind === "working") && mode === "auto" && (
              <span aria-live="polite" className="absolute inline-flex items-center gap-2 rounded-full bg-tinta px-4 py-2 text-sm font-semibold text-papel">
                <Loader label={status.msg ?? "Cargando"} />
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
              className="min-h-11 rounded-lg px-4 text-sm font-semibold text-tinta-suave underline underline-offset-4 hover:text-tinta"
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
            className="ml-auto min-h-12 rounded-lg bg-tomate px-6 font-semibold text-papel hover:bg-tomate-oscuro disabled:cursor-not-allowed disabled:opacity-45"
          >
            Usar recorte
          </button>
        </footer>
      </div>
    </dialog>
  );
}
