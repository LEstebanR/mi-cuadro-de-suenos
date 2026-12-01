"use client";

import { useEffect, useRef, useState } from "react";
import { drawCover } from "@/lib/draw";
import type { Crop, Photo } from "@/lib/types";

interface Props {
  photo: Photo;
  /** alto / ancho del área de la foto dentro de la tarjeta */
  aspect: number;
  current: Crop | undefined;
  /** cambios en vivo (el lienzo se actualiza mientras encuadras) */
  onChange: (crop: Crop | undefined) => void;
  onClose: () => void;
}

const VIEW_W = 640;
const MAX_ZOOM = 3;

/** Encuadrar la foto dentro de su tarjeta: arrastrar para mover y acercar con el control. */
export default function FrameDialog({ photo, aspect, current, onChange, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [crop, setCrop] = useState({ x: current?.x ?? 0.5, y: current?.y ?? 0.5, zoom: current?.zoom ?? 1 });
  const dragRef = useRef<{ px: number; py: number; pointerId: number } | null>(null);
  const viewH = Math.round(VIEW_W * aspect);

  useEffect(() => {
    dialogRef.current?.showModal();
    const image = new Image();
    image.onload = () => setImg(image);
    image.src = photo.src;
  }, [photo.src]);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx || !img) return;
    ctx.clearRect(0, 0, VIEW_W, viewH);
    drawCover(ctx, img, 0, 0, VIEW_W, viewH, crop);
  }, [img, crop, viewH]);

  const commit = (next: { x: number; y: number; zoom: number }) => {
    setCrop(next);
    onChange({ photoId: photo.id, ...next });
  };

  /** Mantiene el centro dentro de los límites para que nunca queden huecos. */
  const clamp = (c: { x: number; y: number; zoom: number }) => {
    if (!img) return c;
    const s = Math.max(VIEW_W / img.naturalWidth, viewH / img.naturalHeight) * c.zoom;
    const halfW = VIEW_W / s / 2 / img.naturalWidth, halfH = viewH / s / 2 / img.naturalHeight;
    return {
      zoom: c.zoom,
      x: Math.min(1 - halfW, Math.max(halfW, c.x)),
      y: Math.min(1 - halfH, Math.max(halfH, c.y)),
    };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    dragRef.current = { px: e.clientX, py: e.clientY, pointerId: e.pointerId };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId || !img) return;
    const r = e.currentTarget.getBoundingClientRect();
    const cssToView = VIEW_W / r.width;
    const s = Math.max(VIEW_W / img.naturalWidth, viewH / img.naturalHeight) * crop.zoom;
    const dx = ((e.clientX - d.px) * cssToView) / s / img.naturalWidth;
    const dy = ((e.clientY - d.py) * cssToView) / s / img.naturalHeight;
    dragRef.current = { ...d, px: e.clientX, py: e.clientY };
    // arrastrar la foto hacia la derecha muestra lo que está a la izquierda
    commit(clamp({ ...crop, x: crop.x - dx, y: crop.y - dy }));
  };
  const onPointerUp = () => {
    dragRef.current = null;
  };
  const onWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const zoom = Math.min(MAX_ZOOM, Math.max(1, crop.zoom * (e.deltaY < 0 ? 1.06 : 1 / 1.06)));
    commit(clamp({ ...crop, zoom }));
  };

  const close = () => dialogRef.current?.close();

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      aria-labelledby="frame-title"
      className="m-auto max-h-[94dvh] w-[min(96vw,720px)] max-w-none rounded-xl bg-papel p-0 text-tinta shadow-2xl"
    >
      <div className="flex max-h-[94dvh] flex-col">
        <header className="flex items-center gap-3 border-b border-linea px-4 py-3 sm:px-6">
          <h2 id="frame-title" className="font-display text-xl font-bold">
            Encuadrar foto
          </h2>
          <button type="button" onClick={close} className="ml-auto min-h-10 rounded-lg px-4 text-sm font-semibold hover:bg-crema">
            Listo
          </button>
        </header>
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4 sm:px-6">
          <p className="text-sm text-tinta-suave">Arrastra la foto para elegir qué parte se ve y usa el control para acercarla.</p>
          <div className="grid place-items-center rounded-lg bg-crema p-3">
            <canvas
              ref={canvasRef}
              width={VIEW_W}
              height={viewH}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onWheel={onWheel}
              role="img"
              aria-label={`Encuadre de la foto: ${photo.alt}`}
              className="block h-auto max-h-[55dvh] w-auto max-w-full cursor-grab touch-none rounded-sm shadow-[0_10px_28px_-14px_rgba(42,33,24,0.45)] active:cursor-grabbing"
            />
          </div>
          <label className="flex items-center gap-3 text-sm font-semibold">
            Acercar
            <input
              type="range"
              min={1}
              max={MAX_ZOOM}
              step={0.01}
              value={crop.zoom}
              onChange={(e) => commit(clamp({ ...crop, zoom: Number(e.target.value) }))}
              className="flex-1 accent-tinta"
            />
          </label>
        </div>
        <footer className="flex items-center gap-2 border-t border-linea px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={() => {
              setCrop({ x: 0.5, y: 0.5, zoom: 1 });
              onChange(undefined);
            }}
            className="min-h-10 rounded-lg px-3 text-sm font-semibold text-tinta-suave hover:bg-crema hover:text-tinta"
          >
            Restablecer
          </button>
          <button type="button" onClick={close} className="ml-auto min-h-11 rounded-lg bg-tinta px-6 text-sm font-semibold text-papel">
            Listo
          </button>
        </footer>
      </div>
    </dialog>
  );
}
