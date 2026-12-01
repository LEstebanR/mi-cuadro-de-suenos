"use client";

import { useEffect, useRef } from "react";
import { resolvePlace } from "@/lib/board";
import { drawBoard, ensureFonts, type ImageState } from "@/lib/draw";
import { CANVAS_SIZES, type Board, type Format, type Photo } from "@/lib/types";

interface Props {
  open: boolean;
  board: Board;
  format: Format;
  photos: Map<string, Photo>;
  images: Map<string, ImageState>;
  onClose: () => void;
}

/** Vista a pantalla completa del cuadro, tal como quedará de fondo (con hora simulada en celular). */
export default function WallpaperPreview({ open, board, format, photos, images, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { w: W, h: H } = CANVAS_SIZES[format];
  const phone = format === "vertical";

  useEffect(() => {
    const d = dialogRef.current;
    if (open && d && !d.open) d.showModal();
    if (!open && d?.open) d.close();
    if (!open) return;
    let alive = true;
    ensureFonts().then(() => {
      const ctx = canvasRef.current?.getContext("2d");
      if (!alive || !ctx) return;
      // mismo dibujo que el PNG: sin selección ni guías
      drawBoard(ctx, board, format, { photos, images, selectedId: null }, (el) => resolvePlace(board, el, format));
    });
    return () => {
      alive = false;
    };
  }, [open, board, format, photos, images]);

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={onClose}
      aria-label="Vista previa como fondo de pantalla"
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-[#0d0b09] p-0 backdrop:bg-[#0d0b09]"
    >
      <div className="grid h-full w-full place-items-center p-4">
        <div
          className={`relative overflow-hidden shadow-2xl ${phone ? "aspect-[9/16] h-[min(92dvh,calc((100vw-2rem)*16/9))] rounded-[2.4rem] ring-[6px] ring-[#2a2622]" : "aspect-video w-[min(96vw,calc(92dvh*16/9))] rounded-2xl"}`}
        >
          <canvas ref={canvasRef} width={W} height={H} className="block h-full w-full" />
          {phone && (
            <div aria-hidden className="pointer-events-none absolute inset-0 flex flex-col items-center text-white [text-shadow:0_1px_12px_rgba(0,0,0,0.45)]">
              <p className="mt-[9%] text-[clamp(0.8rem,2.4dvh,1.1rem)] font-semibold">viernes, 1 de enero</p>
              <p className="text-[clamp(3.5rem,11dvh,6.2rem)] leading-none font-semibold tracking-tight">9:41</p>
              <div className="mt-auto mb-[5%] flex w-full items-end justify-between px-[11%]">
                <span className="grid size-[clamp(2.2rem,5.5dvh,3rem)] place-items-center rounded-full bg-black/35 backdrop-blur-sm">
                  <svg width="45%" height="45%" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M18 6c0 2-2 2-2 4v10a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2V10c0-2-2-2-2-4V2h12zM6 6h12M12 12v0" />
                  </svg>
                </span>
                <span className="mb-[2%] h-[5px] w-[34%] rounded-full bg-white/90" />
                <span className="grid size-[clamp(2.2rem,5.5dvh,3rem)] place-items-center rounded-full bg-black/35 backdrop-blur-sm">
                  <svg width="45%" height="45%" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
                    <circle cx="12" cy="13" r="3" />
                  </svg>
                </span>
              </div>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar vista previa"
          className="fixed top-4 right-4 grid size-11 place-items-center rounded-full bg-white/15 text-white backdrop-blur hover:bg-white/25"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
        <p className="fixed bottom-4 left-1/2 -translate-x-1/2 text-xs text-white/60">Toca en cualquier parte para volver</p>
      </div>
    </dialog>
  );
}
