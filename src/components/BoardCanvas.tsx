"use client";

import { useEffect, useRef } from "react";
import { resolvePlace } from "@/lib/board";
import { drawBoard, hitTest, type HitBox, type ImageState } from "@/lib/draw";
import { CANVAS_SIZES, type Board, type Format, type Photo } from "@/lib/types";

interface Props {
  board: Board;
  format: Format;
  photos: Map<string, Photo>;
  images: Map<string, ImageState>;
  /** cambia cuando termina de cargar una foto o una fuente */
  renderKey: number;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** al empezar a mover: la pieza pasa al frente */
  onGrab: (id: string) => void;
  onMove: (id: string, x: number, y: number) => void;
}

export default function BoardCanvas({ board, format, photos, images, renderKey, selectedId, onSelect, onGrab, onMove }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boxesRef = useRef<HitBox[]>([]);
  const dragRef = useRef<{ id: string; dx: number; dy: number; pointerId: number } | null>(null);
  const { w: W, h: H } = CANVAS_SIZES[format];

  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    boxesRef.current = drawBoard(ctx, board, format, { photos, images, selectedId }, (el) => resolvePlace(board, el, format));
  }, [board, format, photos, images, renderKey, selectedId]);

  const toCanvas = (e: React.PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * W) / r.width, y: ((e.clientY - r.top) * H) / r.height };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = toCanvas(e);
    const id = hitTest(boxesRef.current, p.x, p.y);
    onSelect(id);
    if (!id) return;
    const box = boxesRef.current.find((b) => b.id === id)!;
    dragRef.current = { id, dx: p.x - box.cx, dy: p.y - box.cy, pointerId: e.pointerId };
    e.currentTarget.setPointerCapture(e.pointerId);
    onGrab(id);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const p = toCanvas(e);
    const clamp = (v: number) => Math.min(1, Math.max(0, v));
    onMove(d.id, clamp((p.x - d.dx) / W), clamp((p.y - d.dy) / H));
  };

  const endDrag = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current?.pointerId === e.pointerId) dragRef.current = null;
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLCanvasElement>) => {
    if (!selectedId) return;
    const step = e.shiftKey ? 0.05 : 0.01;
    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const dxy = delta[e.key];
    if (!dxy) return;
    e.preventDefault();
    const el = board.elements.find((x) => x.id === selectedId);
    if (!el) return;
    const p = resolvePlace(board, el, format);
    onGrab(selectedId);
    onMove(selectedId, Math.min(1, Math.max(0, p.x + dxy[0])), Math.min(1, Math.max(0, p.y + dxy[1])));
  };

  return (
    <canvas
      ref={canvasRef}
      width={W}
      height={H}
      tabIndex={0}
      role="img"
      aria-label={`Vista previa del cuadro (${format === "vertical" ? "vertical para celular" : "horizontal"}). Arrastra las fotos y textos para moverlos; con un elemento elegido, usa las flechas del teclado.`}
      className="block h-auto max-h-[78dvh] w-auto max-w-full cursor-grab touch-none rounded-sm shadow-[0_18px_50px_-20px_rgba(42,33,24,0.55)] select-none active:cursor-grabbing"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onKeyDown={onKeyDown}
    />
  );
}
