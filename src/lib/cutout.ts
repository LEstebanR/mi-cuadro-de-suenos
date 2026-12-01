// Recorte de silueta: codificación compacta de la máscara y construcción del «sticker»
// (sujeto + borde blanco de papel). Se usa igual en la vista previa y en el PNG.
import type { Cutout } from "./types";

/** Lado mayor de la máscara guardada. 512 px a 1 bit ≈ 30 KB en base64. */
export const MASK_MAX_SIDE = 512;

function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** fg[i] = true si el píxel i (w×h) pertenece al sujeto. */
export function encodeCutout(photoId: string, fg: Uint8Array, w: number, h: number): Cutout | null {
  const bytes = new Uint8Array(Math.ceil((w * h) / 8));
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!fg[i]) continue;
      bytes[i >> 3] |= 1 << (i & 7);
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) return null; // máscara vacía
  // margen para el borde blanco
  const pad = Math.round(Math.max(w, h) * 0.045);
  const bbox: Cutout["bbox"] = [
    Math.max(0, x0 - pad) / w,
    Math.max(0, y0 - pad) / h,
    Math.min(w, x1 + 1 + pad) / w,
    Math.min(h, y1 + 1 + pad) / h,
  ];
  return { photoId, w, h, bits: toBase64(bytes), bbox };
}

/** Máscara como canvas blanco con alfa (w×h). */
export function decodeMask(c: Cutout): HTMLCanvasElement {
  const bytes = fromBase64(c.bits);
  const canvas = document.createElement("canvas");
  canvas.width = c.w;
  canvas.height = c.h;
  const ctx = canvas.getContext("2d")!;
  const img = ctx.createImageData(c.w, c.h);
  for (let i = 0; i < c.w * c.h; i++) {
    const on = (bytes[i >> 3] >> (i & 7)) & 1;
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = 255;
    img.data[i * 4 + 3] = on ? 255 : 0;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

const stickerCache = new WeakMap<Cutout, { img: HTMLImageElement; canvas: HTMLCanvasElement }>();

/**
 * Sticker recortado a la caja del sujeto: borde blanco que sigue la silueta y la foto encima.
 * Se calcula una vez por recorte y se reutiliza.
 */
export function getSticker(img: HTMLImageElement, c: Cutout): HTMLCanvasElement {
  const hit = stickerCache.get(c);
  if (hit && hit.img === img) return hit.canvas;

  const iw = img.naturalWidth, ih = img.naturalHeight;
  const [bx0, by0, bx1, by1] = c.bbox;
  const sx = Math.round(bx0 * iw), sy = Math.round(by0 * ih);
  const sw = Math.max(1, Math.round((bx1 - bx0) * iw)), sh = Math.max(1, Math.round((by1 - by0) * ih));

  // máscara escalada a la resolución de la foto (suavizada) y recortada a la caja
  const mask = document.createElement("canvas");
  mask.width = sw;
  mask.height = sh;
  const mctx = mask.getContext("2d")!;
  mctx.imageSmoothingEnabled = true;
  mctx.imageSmoothingQuality = "high";
  mctx.drawImage(decodeMask(c), bx0 * c.w, by0 * c.h, (bx1 - bx0) * c.w, (by1 - by0) * c.h, 0, 0, sw, sh);

  const out = document.createElement("canvas");
  out.width = sw;
  out.height = sh;
  const ctx = out.getContext("2d")!;

  // borde de papel: la máscara dilatada en círculo, pintada de blanco
  const r = Math.max(4, Math.round(Math.max(sw, sh) * 0.022));
  for (let a = 0; a < 24; a++) {
    const t = (a / 24) * Math.PI * 2;
    ctx.drawImage(mask, Math.cos(t) * r, Math.sin(t) * r);
  }
  ctx.drawImage(mask, 0, 0);
  ctx.globalCompositeOperation = "source-in";
  ctx.fillStyle = "#f8f4ea";
  ctx.fillRect(0, 0, sw, sh);

  // sujeto
  const subject = document.createElement("canvas");
  subject.width = sw;
  subject.height = sh;
  const sctx = subject.getContext("2d")!;
  sctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
  sctx.globalCompositeOperation = "destination-in";
  sctx.drawImage(mask, 0, 0);

  ctx.globalCompositeOperation = "source-over";
  ctx.drawImage(subject, 0, 0);
  stickerCache.set(c, { img, canvas: out });
  return out;
}

/** Recorte manual: rellena el contorno dibujado (puntos normalizados 0..1) y lo codifica como máscara. */
export function cutoutFromPolygon(photoId: string, points: { x: number; y: number }[], imgW: number, imgH: number): Cutout | null {
  if (points.length < 3) return null;
  const scale = Math.min(1, MASK_MAX_SIDE / Math.max(imgW, imgH));
  const w = Math.max(1, Math.round(imgW * scale)), h = Math.max(1, Math.round(imgH * scale));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.beginPath();
  points.forEach((p, i) => (i ? ctx.lineTo(p.x * w, p.y * h) : ctx.moveTo(p.x * w, p.y * h)));
  ctx.closePath();
  ctx.fillStyle = "#fff";
  ctx.fill();
  const a = ctx.getImageData(0, 0, w, h).data;
  const fg = new Uint8Array(w * h);
  let count = 0;
  for (let i = 0; i < w * h; i++) if (a[i * 4 + 3] >= 128) {
    fg[i] = 1;
    count++;
  }
  // contornos diminutos (un toque accidental) no cuentan
  if (count < w * h * 0.005) return null;
  return encodeCutout(photoId, fg, w, h);
}
