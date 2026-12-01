// Dibujo en Canvas 2D. La vista previa y el PNG usan exactamente esta función.
import {
  CANVAS_SIZES,
  COLORS,
  FONTS,
  type Board,
  type BoardElement,
  type ColorId,
  type FontId,
  type Format,
  type Photo,
  type Place,
} from "./types";

export type ImageState = HTMLImageElement | "loading" | "error";

export interface HitBox {
  id: string;
  cx: number;
  cy: number;
  w: number;
  h: number;
  rot: number; // radianes
}

export interface DrawOptions {
  photos: Map<string, Photo>;
  images: Map<string, ImageState>;
  selectedId?: string | null;
}

/* ---------- utilidades ---------- */

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const fontOf = (id: FontId) => FONTS.find((f) => f.id === id) ?? FONTS[0];
export const colorOf = (id: ColorId) => COLORS.find((c) => c.id === id) ?? COLORS[0];
export const cssFont = (id: FontId, px: number) => {
  const f = fontOf(id);
  return `${f.weight} ${Math.round(px * f.scale)}px ${f.family}`;
};

/** Contorno de papel cortado: rectángulo con bordes irregulares. */
function tornRect(ctx: CanvasRenderingContext2D, w: number, h: number, jitter: number, step: number, rnd: () => number) {
  const x0 = -w / 2, y0 = -h / 2;
  const j = () => (rnd() - 0.5) * 2 * jitter;
  ctx.beginPath();
  ctx.moveTo(x0 + j(), y0 + j());
  for (let x = x0 + step; x < x0 + w; x += step) ctx.lineTo(x, y0 + j());
  ctx.lineTo(x0 + w + j(), y0 + j());
  for (let y = y0 + step; y < y0 + h; y += step) ctx.lineTo(x0 + w + j(), y);
  ctx.lineTo(x0 + w + j(), y0 + h + j());
  for (let x = x0 + w - step; x > x0; x -= step) ctx.lineTo(x, y0 + h + j());
  ctx.lineTo(x0 + j(), y0 + h + j());
  for (let y = y0 + h - step; y > y0; y -= step) ctx.lineTo(x0 + j(), y);
  ctx.closePath();
}

/** Parte el texto en líneas que caben en maxWidth (respeta saltos de línea). */
export function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    let line = "";
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width <= maxWidth || !line) line = test;
      else {
        lines.push(line);
        line = word;
      }
    }
    lines.push(line);
  }
  return lines;
}

/** Ajusta el tamaño de letra para que el texto quepa en maxLines; si no cabe, corta con «…». */
function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  font: FontId,
  maxWidth: number,
  maxLines: number,
  startPx: number,
  minPx: number,
): { lines: string[]; px: number } {
  let px = startPx;
  for (;;) {
    ctx.font = cssFont(font, px);
    const lines = wrapText(ctx, text, maxWidth);
    const tooWide = lines.some((l) => ctx.measureText(l).width > maxWidth);
    if ((lines.length <= maxLines && !tooWide) || px <= minPx) {
      if (lines.length > maxLines || tooWide) {
        const kept = lines.slice(0, maxLines);
        for (let i = 0; i < kept.length; i++) {
          let l = kept[i];
          const last = i === kept.length - 1 && lines.length > maxLines;
          if (ctx.measureText(l).width <= maxWidth && !last) continue;
          while (l.length > 1 && ctx.measureText(l + "…").width > maxWidth) l = l.slice(0, -1);
          kept[i] = l.trimEnd() + "…";
        }
        return { lines: kept, px };
      }
      return { lines, px };
    }
    px = Math.max(minPx, px * 0.92);
  }
}

/* ---------- fondo ---------- */

const bgCache = new Map<Format, HTMLCanvasElement>();

/** Papel kraft con fibras y viñeta. Determinista para que vista previa y PNG coincidan. */
export function getBackground(format: Format): HTMLCanvasElement {
  const cached = bgCache.get(format);
  if (cached) return cached;
  const { w, h } = CANVAS_SIZES[format];
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  const rnd = mulberry32(2027);
  ctx.fillStyle = "#d9c5a3";
  ctx.fillRect(0, 0, w, h);

  // grano
  const gw = Math.round(w / 2), gh = Math.round(h / 2);
  const grain = document.createElement("canvas");
  grain.width = gw;
  grain.height = gh;
  const gctx = grain.getContext("2d")!;
  const img = gctx.createImageData(gw, gh);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = (rnd() - 0.5) * 34;
    img.data[i] = 217 + v;
    img.data[i + 1] = 197 + v * 0.95;
    img.data[i + 2] = 163 + v * 0.85;
    img.data[i + 3] = 255;
  }
  gctx.putImageData(img, 0, 0);
  ctx.globalAlpha = 0.55;
  ctx.drawImage(grain, 0, 0, w, h);
  ctx.globalAlpha = 1;

  // fibras
  for (let i = 0; i < 700; i++) {
    const x = rnd() * w, y = rnd() * h, len = 8 + rnd() * 40, a = rnd() * Math.PI;
    ctx.strokeStyle = rnd() > 0.5 ? "rgba(120,90,50,0.10)" : "rgba(255,245,225,0.14)";
    ctx.lineWidth = 0.6 + rnd() * 1.2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    ctx.stroke();
  }

  // viñeta
  const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.75);
  g.addColorStop(0, "rgba(70,40,10,0)");
  g.addColorStop(1, "rgba(70,40,10,0.28)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  bgCache.set(format, c);
  return c;
}

/* ---------- distribución automática ---------- */

const GRID: Record<Format, (n: number) => [cols: number, rows: number]> = {
  vertical: (n) => (n <= 1 ? [1, 1] : n === 2 ? [1, 2] : n <= 4 ? [2, 2] : n <= 6 ? [2, 3] : [3, 3]),
  horizontal: (n) => (n <= 1 ? [1, 1] : n <= 4 ? [n, 1] : n <= 6 ? [3, 2] : n <= 8 ? [4, 2] : [5, 2]),
};

/** Posición por defecto de la tarjeta i de n (rejilla con un poco de desorden de collage). */
export function autoPlace(format: Format, index: number, count: number, seed: number): Place {
  const { w: W, h: H } = CANVAS_SIZES[format];
  const rnd = mulberry32(seed + (format === "vertical" ? 11 : 23));
  const n = Math.max(1, count);
  const [cols, rows] = GRID[format](n);
  const top = format === "vertical" ? 0.2 : 0.22;
  const area = { x: 0.035 * W, y: top * H, w: 0.93 * W, h: (0.975 - top) * H };
  const cellW = area.w / cols, cellH = area.h / rows;
  const row = Math.floor(index / cols) % rows;
  const inRow = Math.min(cols, n - row * cols);
  const col = index % cols;
  const offsetX = ((cols - inRow) * cellW) / 2;
  const cellAspect = cellH / cellW;
  const aspect = Math.min(1.3, Math.max(0.72, cellAspect * 0.95));
  const cardW = Math.min(cellW * 0.9, (cellH * 0.86) / aspect);
  const cx = area.x + offsetX + cellW * (col + 0.5) + (rnd() - 0.5) * cellW * 0.06;
  const cy = area.y + cellH * (row + 0.5) + (rnd() - 0.5) * cellH * 0.05;
  return { x: cx / W, y: cy / H, w: cardW / W, aspect, rot: (rnd() - 0.5) * 9 };
}

export function titlePlace(format: Format): Place {
  return { x: 0.5, y: format === "vertical" ? 0.095 : 0.11, w: 0, aspect: 0, rot: -1.5 };
}

export function loosePlace(format: Format, seed: number): Place {
  const rnd = mulberry32(seed);
  return {
    x: 0.5 + (rnd() - 0.5) * 0.2,
    y: 0.55 + (rnd() - 0.5) * 0.2,
    w: format === "vertical" ? 0.42 : 0.24,
    aspect: 0.8,
    rot: (rnd() - 0.5) * 10,
  };
}

/* ---------- elementos ---------- */

function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const s = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const sw = w / s, sh = h / s;
  ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, x, y, w, h);
}

/** Tarjeta de foto como recorte de revista: papel, foto, cinta y (si es meta) etiqueta con el texto. */
function drawCard(ctx: CanvasRenderingContext2D, el: BoardElement & { kind: "goal" | "photo" }, place: Place, W: number, H: number, opts: DrawOptions): HitBox {
  const rnd = mulberry32(el.seed);
  const k = Math.min(W, H) / 1080;
  const w = place.w * W, h = w * place.aspect;
  const cx = place.x * W, cy = place.y * H, rot = (place.rot * Math.PI) / 180;
  const margin = Math.max(6, w * 0.035);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot);

  // papel con sombra
  ctx.save();
  ctx.shadowColor = "rgba(45,28,10,0.38)";
  ctx.shadowBlur = 22 * k;
  ctx.shadowOffsetX = 4 * k;
  ctx.shadowOffsetY = 9 * k;
  tornRect(ctx, w, h, margin * 0.35, Math.max(6, w / 30), rnd);
  ctx.fillStyle = "#f8f4ea";
  ctx.fill();
  ctx.restore();

  // foto (recortada con tijera: borde apenas irregular)
  const pw = w - margin * 2, ph = h - margin * 2;
  ctx.save();
  tornRect(ctx, pw, ph, margin * 0.12, Math.max(10, w / 18), rnd);
  ctx.clip();
  const photo = el.photoId ? opts.photos.get(el.photoId) : undefined;
  const img = photo ? opts.images.get(photo.id) : undefined;
  if (img instanceof HTMLImageElement) {
    drawCover(ctx, img, -pw / 2, -ph / 2, pw, ph);
    // tono de papel impreso
    ctx.fillStyle = "rgba(255,236,205,0.10)";
    ctx.fillRect(-pw / 2, -ph / 2, pw, ph);
  } else {
    // foto ausente o con error: fondo de color; el texto de la meta va encima en la etiqueta
    const g = ctx.createLinearGradient(-pw / 2, -ph / 2, pw / 2, ph / 2);
    g.addColorStop(0, "#e9b04a");
    g.addColorStop(1, "#b8361f");
    ctx.fillStyle = g;
    ctx.fillRect(-pw / 2, -ph / 2, pw, ph);
    if (el.kind === "photo" || !el.text.trim()) {
      ctx.fillStyle = "rgba(255,248,239,0.9)";
      ctx.font = `600 ${Math.round(w * 0.06)}px "Archivo Variable", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(img === "loading" ? "Cargando…" : "Sin foto", 0, 0);
    }
  }
  ctx.restore();

  // cinta adhesiva
  ctx.save();
  ctx.translate((rnd() - 0.5) * w * 0.25, -h / 2 + margin * 0.4);
  ctx.rotate(((rnd() - 0.5) * 14 * Math.PI) / 180);
  tornRect(ctx, w * 0.3, Math.max(18, w * 0.075), 1.5 * k, Math.max(4, w * 0.012), rnd);
  ctx.fillStyle = "rgba(240,228,196,0.72)";
  ctx.fill();
  ctx.restore();

  // etiqueta con el propósito
  if (el.kind === "goal" && el.text.trim()) {
    const color = colorOf(el.color);
    const maxW = w * 0.86;
    const pad = Math.max(10, w * 0.035);
    const { lines, px } = fitText(ctx, el.text.trim(), el.font, maxW - pad * 2, 3, Math.max(20, w * 0.085), Math.max(14, w * 0.045));
    ctx.font = cssFont(el.font, px);
    const lh = px * fontOf(el.font).scale * 1.12;
    const textW = Math.max(...lines.map((l) => ctx.measureText(l).width));
    const sw = Math.min(maxW, textW + pad * 2);
    const sh = lines.length * lh + pad * 1.2;
    const sy = h / 2 - sh / 2 - margin * 0.2 - h * 0.04;
    ctx.save();
    ctx.translate((rnd() - 0.5) * w * 0.05, sy);
    ctx.rotate(((rnd() - 0.5) * 4 * Math.PI) / 180);
    ctx.save();
    ctx.shadowColor = "rgba(30,18,6,0.35)";
    ctx.shadowBlur = 8 * k;
    ctx.shadowOffsetY = 3 * k;
    tornRect(ctx, sw, sh, 2 * k, Math.max(6, sw / 24), rnd);
    ctx.fillStyle = color.bg;
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = color.fg;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    lines.forEach((l, i) => ctx.fillText(l, 0, (i - (lines.length - 1) / 2) * lh + px * 0.04));
    ctx.restore();
  }

  ctx.restore();
  return { id: el.id, cx, cy, w, h, rot };
}

/** Texto libre: cada línea es una tira de papel recortada. */
function drawText(ctx: CanvasRenderingContext2D, el: BoardElement & { kind: "text" }, place: Place, W: number, H: number): HitBox {
  const rnd = mulberry32(el.seed);
  const k = Math.min(W, H) / 1080;
  const color = colorOf(el.color);
  const cx = place.x * W, cy = place.y * H, rot = (place.rot * Math.PI) / 180;
  const px = el.size;
  const pad = px * 0.28;
  const { lines } = fitText(ctx, el.text.trim() || "Texto", el.font, W * 0.86 - pad * 2, 6, px, px);
  ctx.font = cssFont(el.font, px);
  const lh = px * fontOf(el.font).scale * 1.3;
  const widths = lines.map((l) => ctx.measureText(l).width + pad * 2);
  const totalH = lines.length * lh;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  lines.forEach((line, i) => {
    const y = -totalH / 2 + lh * (i + 0.5);
    const sw = widths[i], sh = lh * 0.96;
    ctx.save();
    ctx.translate((rnd() - 0.5) * px * 0.3, y);
    ctx.rotate(((rnd() - 0.5) * 3 * Math.PI) / 180);
    ctx.save();
    ctx.shadowColor = "rgba(30,18,6,0.32)";
    ctx.shadowBlur = 8 * k;
    ctx.shadowOffsetY = 3 * k;
    tornRect(ctx, sw, sh, 2.2 * k, Math.max(6, sh / 3), rnd);
    ctx.fillStyle = color.bg;
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = color.fg;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(line, 0, px * 0.05);
    ctx.restore();
  });
  ctx.restore();
  return { id: el.id, cx, cy, w: Math.max(...widths) + px * 0.3, h: totalH, rot };
}

function drawSelection(ctx: CanvasRenderingContext2D, box: HitBox, k: number) {
  ctx.save();
  ctx.translate(box.cx, box.cy);
  ctx.rotate(box.rot);
  ctx.setLineDash([14 * k, 10 * k]);
  ctx.lineWidth = 4 * k;
  ctx.strokeStyle = "#b8361f";
  ctx.strokeRect(-box.w / 2 - 10 * k, -box.h / 2 - 10 * k, box.w + 20 * k, box.h + 20 * k);
  ctx.restore();
}

/** Dibuja el cuadro completo y devuelve las zonas tocables (de abajo hacia arriba). */
export function drawBoard(ctx: CanvasRenderingContext2D, board: Board, format: Format, opts: DrawOptions, placeOf: (el: BoardElement) => Place): HitBox[] {
  const { w: W, h: H } = CANVAS_SIZES[format];
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.drawImage(getBackground(format), 0, 0);
  const boxes: HitBox[] = [];
  const ordered = [...board.elements].sort((a, b) => a.z - b.z);
  for (const el of ordered) {
    const place = placeOf(el);
    boxes.push(el.kind === "text" ? drawText(ctx, el, place, W, H) : drawCard(ctx, el, place, W, H, opts));
  }
  const sel = opts.selectedId ? boxes.find((b) => b.id === opts.selectedId) : undefined;
  if (sel) drawSelection(ctx, sel, Math.min(W, H) / 1080);
  return boxes;
}

export function hitTest(boxes: HitBox[], x: number, y: number): string | null {
  for (let i = boxes.length - 1; i >= 0; i--) {
    const b = boxes[i];
    const dx = x - b.cx, dy = y - b.cy;
    const lx = dx * Math.cos(-b.rot) - dy * Math.sin(-b.rot);
    const ly = dx * Math.sin(-b.rot) + dy * Math.cos(-b.rot);
    if (Math.abs(lx) <= b.w / 2 && Math.abs(ly) <= b.h / 2) return b.id;
  }
  return null;
}

/* ---------- carga de recursos ---------- */

export async function ensureFonts(): Promise<void> {
  if (typeof document === "undefined" || !document.fonts) return;
  await Promise.all(FONTS.map((f) => document.fonts.load(cssFont(f.id, 40), "Añé2027").catch(() => undefined)));
  await document.fonts.ready;
}
