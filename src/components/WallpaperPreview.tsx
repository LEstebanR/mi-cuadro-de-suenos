"use client";

import { useEffect, useRef } from "react";
import { resolvePlace } from "@/lib/board";
import { drawBoard, ensureFonts, fontsOf, type ImageState } from "@/lib/draw";
import { CANVAS_SIZES, type Board, type Format, type Photo } from "@/lib/types";

interface Props {
  open: boolean;
  board: Board;
  format: Format;
  photos: Map<string, Photo>;
  images: Map<string, ImageState>;
  onToggleLockSpace: () => void;
  onClose: () => void;
}

/** Vista a pantalla completa del cuadro, tal como quedará de fondo (con hora simulada en celular). */
export default function WallpaperPreview({ open, board, format, photos, images, onToggleLockSpace, onClose }: Props) {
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
    ensureFonts(fontsOf(board)).then(() => {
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
          style={phone ? { containerType: "size" } : undefined}
          className={`relative overflow-hidden shadow-2xl ${phone ? "aspect-[9/16] h-[min(92dvh,calc((100vw-2rem)*16/9))] rounded-[2.4rem] ring-[6px] ring-[#2a2622]" : "aspect-video w-[min(96vw,calc(92dvh*16/9))] rounded-2xl"}`}
        >
          <canvas ref={canvasRef} width={W} height={H} className="block h-full w-full" />
          {phone && (
            <div aria-hidden className="pointer-events-none absolute inset-0 flex flex-col items-center text-white [text-shadow:0_1px_12px_rgba(0,0,0,0.45)]">
              {/* medidas relativas al marco del teléfono (cqh), como en una pantalla de bloqueo real */}
              <p className="mt-[6.5cqh] text-[2.3cqh] font-semibold">viernes, 1 de enero</p>
              <p className="text-[11.5cqh] leading-[1.05] font-semibold tracking-tight">9:41</p>
              <div className="mt-auto mb-[3.5cqh] flex w-full items-end justify-between px-[11%]">
                <span className="grid size-[6.5cqh] place-items-center rounded-full bg-black/35 backdrop-blur-sm">
                  <svg width="45%" height="45%" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M18 6c0 2-2 2-2 4v10a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2V10c0-2-2-2-2-4V2h12zM6 6h12M12 12v0" />
                  </svg>
                </span>
                <span className="mb-[2%] h-[5px] w-[34%] rounded-full bg-white/90" />
                <span className="grid size-[6.5cqh] place-items-center rounded-full bg-black/35 backdrop-blur-sm">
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
          className="fixed top-4 right-4 grid size-11 place-items-center rounded-lg bg-white/15 text-white hover:bg-white/25"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
        <div className="fixed inset-x-0 bottom-3 flex flex-col items-center gap-2 px-4">
          {phone && (
            <label
              onClick={(e) => e.stopPropagation()}
              className="flex cursor-pointer items-center gap-3 rounded-full bg-white/12 py-2 pr-4 pl-2 text-sm text-white backdrop-blur hover:bg-white/20"
            >
              <span className="relative inline-flex h-6 w-11 shrink-0 items-center">
                <input type="checkbox" role="switch" checked={!!board.lockSpace} onChange={onToggleLockSpace} className="peer sr-only" />
                <span className="absolute inset-0 rounded-full bg-white/25 transition-colors peer-checked:bg-tomate peer-focus-visible:ring-2 peer-focus-visible:ring-white" />
                <span className="absolute left-0.5 size-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
              </span>
              Dejar espacio para la hora
            </label>
          )}
          <p className="text-xs text-white/55">
            {phone ? "Actívalo si lo usarás de fondo de pantalla · toca afuera para volver" : "Toca en cualquier parte para volver"}
          </p>
        </div>
      </div>
    </dialog>
  );
}
