"use client";

import { useEffect, useRef, useState } from "react";
import { resolvePlace } from "@/lib/board";
import { drawBoard, handlePoint, hitTest, type HitBox, type ImageState } from "@/lib/draw";
import { CANVAS_SIZES, type Board, type Format, type Photo } from "@/lib/types";

/** Tamaño de la manija en px de pantalla (se convierte a px del lienzo según la escala). */
const HANDLE_CSS_RADIUS = 13;
const HANDLE_CSS_HIT = 24;

interface Props {
  board: Board;
  format: Format;
  photos: Map<string, Photo>;
  images: Map<string, ImageState>;
  /** cambia cuando termina de cargar una foto o una fuente */
  renderKey: number;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** al empezar a mover o escalar: la pieza pasa al frente */
  onGrab: (id: string) => void;
  onMove: (id: string, x: number, y: number) => void;
  /** escala respecto al tamaño que tenía al empezar a arrastrar la manija */
  onScale: (id: string, base: number, factor: number) => void;
  /** giro absoluto en grados (gesto de dos dedos) */
  onRotateTo: (id: string, deg: number) => void;
  /** cuadro de ejemplo: solo se muestra, no se edita */
  readOnly?: boolean;
  /** alto del lienzo en pantalla (para igualar paneles vecinos) */
  onDisplayHeight?: (h: number) => void;
}

type Drag =
  | { mode: "move"; id: string; dx: number; dy: number; pointerId: number }
  | { mode: "scale"; id: string; base: number; startDist: number; cx: number; cy: number; pointerId: number }
  | { mode: "pinch"; id: string; base: number; baseRot: number; startDist: number; startAngle: number; pointerId: number };

export default function BoardCanvas({ board, format, photos, images, renderKey, selectedId, onSelect, onGrab, onMove, onScale, onRotateTo, readOnly = false, onDisplayHeight }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boxesRef = useRef<HitBox[]>([]);
  const dragRef = useRef<Drag | null>(null);
  /** toque pendiente en celular: se elige la pieza al soltar si el dedo no se desplazó */
  const tapRef = useRef<{ id: string | null; x: number; y: number; pointerId: number } | null>(null);
  /** dedos sobre el lienzo, para pellizcar y girar */
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const dragActiveRef = useRef(false);
  const selectedRef = useRef(selectedId);
  const [cssWidth, setCssWidth] = useState(0);
  const { w: W, h: H } = CANVAS_SIZES[format];
  const k = Math.min(W, H) / 1080;
  const pxPerCss = cssWidth ? W / cssWidth : 2.5;

  // la manija debe verse igual de grande en pantalla sin importar la escala del lienzo
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setCssWidth(r.width);
      onDisplayHeight?.(r.height);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [onDisplayHeight]);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    boxesRef.current = drawBoard(
      ctx,
      board,
      format,
      { photos, images, selectedId, handleRadius: HANDLE_CSS_RADIUS * pxPerCss, safeZones: selectedId !== null },
      (el) => resolvePlace(board, el, format),
    );
  }, [board, format, photos, images, renderKey, selectedId, pxPerCss]);

  const toCanvas = (e: { clientX: number; clientY: number }) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * W) / r.width, y: ((e.clientY - r.top) * H) / r.height };
  };

  /** ¿El punto cae sobre la manija o la pieza elegida? Solo eso captura el dedo. */
  const onSelectedOrHandle = (x: number, y: number): boolean => {
    const sel = selectedRef.current;
    const box = sel ? boxesRef.current.find((b) => b.id === sel) : undefined;
    if (!box) return false;
    const hp = handlePoint(box, k);
    if (Math.hypot(x - hp.x, y - hp.y) <= HANDLE_CSS_HIT * pxPerCss) return true;
    return hitTest(boxesRef.current, x, y) === sel;
  };
  const onSelectedOrHandleRef = useRef(onSelectedOrHandle);
  // el escuchador nativo de toques lee siempre la selección y la escala actuales
  useEffect(() => {
    selectedRef.current = selectedId;
    onSelectedOrHandleRef.current = onSelectedOrHandle;
  });

  // En celular: deslizar sobre el lienzo desplaza la página, salvo que el dedo empiece sobre
  // la pieza elegida (o su manija); ahí se bloquea el desplazamiento para poder arrastrarla.
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const onTouchStart = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t) return;
      if (e.touches.length > 1) {
        // segundo dedo mientras se arrastra la pieza elegida: el gesto es para la pieza, no para la página
        if (dragActiveRef.current) e.preventDefault();
        return;
      }
      const r = el.getBoundingClientRect();
      const x = ((t.clientX - r.left) * el.width) / r.width;
      const y = ((t.clientY - r.top) * el.height) / r.height;
      if (onSelectedOrHandleRef.current(x, y)) e.preventDefault();
    };
    el.addEventListener("touchstart", onTouchStart, { passive: false });
    return () => el.removeEventListener("touchstart", onTouchStart);
  }, []);

  const baseRot = (id: string) => {
    const el = board.elements.find((x) => x.id === id);
    return el ? resolvePlace(board, el, format).rot : 0;
  };

  const baseSize = (id: string) => {
    const el = board.elements.find((x) => x.id === id);
    if (!el) return 1;
    return el.kind === "text" ? el.size : resolvePlace(board, el, format).w;
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (readOnly) return;
    const p = toCanvas(e);
    if (e.pointerType === "touch") pointersRef.current.set(e.pointerId, p);
    // segundo dedo con una pieza en movimiento: pellizcar para el tamaño y girar
    const d0 = dragRef.current;
    if (e.pointerType === "touch" && d0 && d0.mode === "move" && pointersRef.current.size === 2) {
      const [a, b] = [...pointersRef.current.values()];
      dragRef.current = {
        mode: "pinch",
        id: d0.id,
        base: baseSize(d0.id),
        baseRot: baseRot(d0.id),
        startDist: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)),
        startAngle: Math.atan2(b.y - a.y, b.x - a.x),
        pointerId: d0.pointerId,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }
    // ¿tocó la manija del elemento elegido?
    const selBox = selectedId ? boxesRef.current.find((b) => b.id === selectedId) : undefined;
    if (selBox) {
      const hp = handlePoint(selBox, k);
      if (Math.hypot(p.x - hp.x, p.y - hp.y) <= HANDLE_CSS_HIT * pxPerCss) {
        dragRef.current = {
          mode: "scale",
          id: selBox.id,
          base: baseSize(selBox.id),
          startDist: Math.max(1, Math.hypot(p.x - selBox.cx, p.y - selBox.cy)),
          cx: selBox.cx,
          cy: selBox.cy,
          pointerId: e.pointerId,
        };
        e.currentTarget.setPointerCapture(e.pointerId);
        dragActiveRef.current = true;
        onGrab(selBox.id);
        return;
      }
    }
    const id = hitTest(boxesRef.current, p.x, p.y);
    if (e.pointerType === "touch" && id !== selectedId) {
      // en celular, tocar elige la pieza (al soltar); arrastrar sin elegirla desplaza la página
      tapRef.current = { id, x: e.clientX, y: e.clientY, pointerId: e.pointerId };
      return;
    }
    onSelect(id);
    if (!id) return;
    const box = boxesRef.current.find((b) => b.id === id)!;
    dragRef.current = { mode: "move", id, dx: p.x - box.cx, dy: p.y - box.cy, pointerId: e.pointerId };
    dragActiveRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    onGrab(id);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === "touch" && pointersRef.current.has(e.pointerId)) pointersRef.current.set(e.pointerId, toCanvas(e));
    const d = dragRef.current;
    if (d?.mode === "pinch") {
      const pts = [...pointersRef.current.values()];
      if (pts.length < 2) return;
      const [a, b] = pts;
      onScale(d.id, d.base, Math.hypot(b.x - a.x, b.y - a.y) / d.startDist);
      onRotateTo(d.id, d.baseRot + ((Math.atan2(b.y - a.y, b.x - a.x) - d.startAngle) * 180) / Math.PI);
      return;
    }
    if (!d || d.pointerId !== e.pointerId) return;
    const p = toCanvas(e);
    if (d.mode === "scale") {
      onScale(d.id, d.base, Math.hypot(p.x - d.cx, p.y - d.cy) / d.startDist);
      return;
    }
    const clamp = (v: number) => Math.min(1, Math.max(0, v));
    onMove(d.id, clamp((p.x - d.dx) / W), clamp((p.y - d.dy) / H));
  };

  const endDrag = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (dragRef.current?.mode === "pinch") {
      // al levantar un dedo termina el pellizco (no se retoma el arrastre para evitar saltos)
      if (pointersRef.current.size < 2) dragRef.current = null;
    } else if (dragRef.current?.pointerId === e.pointerId) dragRef.current = null;
    dragActiveRef.current = dragRef.current !== null;
    const tap = tapRef.current;
    if (tap && tap.pointerId === e.pointerId) {
      tapRef.current = null;
      // un toque (sin desplazamiento) elige la pieza; si la página se desplazó, llega pointercancel
      if (e.type === "pointerup" && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 12) onSelect(tap.id);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLCanvasElement>) => {
    if (!selectedId) return;
    if (e.key === "+" || e.key === "-") {
      e.preventDefault();
      onScale(selectedId, baseSize(selectedId), e.key === "+" ? 1.08 : 1 / 1.08);
      return;
    }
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
      aria-label={`Vista previa del cuadro (${format === "vertical" ? "vertical para celular" : "horizontal"}). Arrastra fotos y textos para moverlos y la manija de la esquina para cambiar su tamaño. Con el teclado: flechas para mover, + y − para el tamaño.`}
      className={`block h-auto w-full max-w-full touch-pan-y touch-pinch-zoom select-none sm:max-h-[80dvh] sm:w-auto sm:rounded-sm sm:shadow-[0_10px_28px_-14px_rgba(42,33,24,0.45)] lg:max-h-[calc(100dvh-190px)] ${readOnly ? "cursor-default" : "cursor-grab active:cursor-grabbing"}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onKeyDown={onKeyDown}
    />
  );
}
